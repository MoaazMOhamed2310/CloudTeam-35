// My loans and bookings: return a tool, report damage, cancel a booking (owner: Mayan)
// GET   /api/loans
// PATCH /api/loans/:id/return            { condition }
// POST  /api/tools/:id/report            { note, photo }  the photo is saved in S3
// GET   /api/reservations
// PATCH /api/reservations/:id/cancel
// GET   /api/fines

const activeList = document.querySelector('#active-list');
const historyBody = document.querySelector('#history-body');

function makeLoanRow(loan) {
  const row = document.createElement('li');
  row.className = 'row';

  const icon = document.createElement('span');
  icon.className = 'row__icon';
  icon.append(createIcon('tool'));

  const body = document.createElement('div');
  body.className = 'row__body';
  const title = document.createElement('p');
  title.className = 'row__title';
  title.textContent = loan.toolName;
  const meta = document.createElement('p');
  meta.className = 'row__meta';
  meta.textContent = `Borrowed ${relativeDay(new Date(loan.checkoutDate)).toLowerCase()} · Due ${shortDate.format(parseDay(loan.dueDate))} `;
  meta.append(makeCountdown(loan.dueDate));
  body.append(title, meta);
  if (loan.overdue) {
    title.append(' ', makeBadge('overdue'));
    const fine = document.createElement('p');
    fine.className = 'row__meta fine-note';
    fine.textContent = `Late fine so far: ${loan.fineSoFar} EGP. It grows every day until you return it.`;
    body.append(fine);
  }

  // Condition drop-down + Return + Report damage
  const condition = document.createElement('select');
  condition.className = 'select select--sm';
  condition.setAttribute('aria-label', `Condition of ${loan.toolName}`);
  ['good', 'fair', 'damaged'].forEach((value) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = statusText(value);
    condition.append(option);
  });

  const returnButton = document.createElement('button');
  returnButton.type = 'button';
  returnButton.className = 'btn btn--primary btn--sm';
  returnButton.textContent = 'Return';
  returnButton.setAttribute('aria-label', `Return ${loan.toolName}`);
  returnButton.addEventListener('click', () => returnTool(loan, condition.value));

  const reportButton = document.createElement('button');
  reportButton.type = 'button';
  reportButton.className = 'btn btn--ghost btn--sm';
  reportButton.textContent = 'Report damage';
  reportButton.setAttribute('aria-label', `Report ${loan.toolName} as damaged`);
  reportButton.addEventListener('click', () => reportDamage(loan));

  const actions = document.createElement('div');
  actions.className = 'loan-actions';
  actions.append(condition, returnButton, reportButton);

  row.append(icon, body, actions);
  return row;
}

let currentLoans = [];

function showLoans(loans) {
  currentLoans = loans;
  const onLoan = loans.filter((l) => l.status === 'on_loan');
  const returned = loans.filter((l) => l.status === 'returned');

  activeList.replaceChildren();
  if (onLoan.length === 0) {
    activeList.append(emptyMessage('Nothing borrowed', 'Tools you borrow will show up here.'));
  }
  onLoan.forEach((loan) => activeList.append(makeLoanRow(loan)));
  document.querySelector('#active-count').textContent = `${onLoan.length} on loan`;

  historyBody.replaceChildren();
  if (returned.length === 0) {
    historyBody.append(emptyRow(5, 'No returned tools yet'));
  }
  returned.forEach((loan) => {
    const row = document.createElement('tr');
    row.append(
      makeCell('Tool', loan.toolName),
      makeCell('Category', loan.category),
      makeCell('Borrowed', shortDate.format(new Date(loan.checkoutDate))),
      makeCell('Returned', shortDate.format(new Date(loan.returnDate))),
      makeCell('Condition', makeBadge(loan.returnCondition))
    );
    historyBody.append(row);
  });
}

async function returnTool(loan, condition) {
  try {
    const result = await sendJson(`/loans/${loan.id}/return`, 'PATCH', { condition });
    if (result.fine) {
      showMessage(`${loan.toolName} returned ${result.fine.daysLate} day(s) late. Fine: ${result.fine.amount} EGP.`, true);
    } else {
      showMessage(`${loan.toolName} returned on time. Thank you!`);
    }
    loadLoans();
  } catch (error) {
    showMessage(error.message, true);
  }
}

// ---------------- Report damage (with an optional photo for S3) ----------------
const MAX_PHOTO_BYTES = 1024 * 1024;
const reportCard = document.querySelector('#report-card');
const reportForm = document.querySelector('#report-form');
const reportTool = document.querySelector('#report-tool');
const reportNote = document.querySelector('#report-note');
const reportPhoto = document.querySelector('#report-photo');
const reportPreview = document.querySelector('#report-preview');
const reportError = document.querySelector('#report-form-error');
let photoData = null;   // the chosen photo as a data: URL

function reportDamage(loan) {
  // Only tools the resident has right now can be reported
  reportTool.replaceChildren();
  currentLoans.filter((l) => l.status === 'on_loan').forEach((l) => {
    const option = document.createElement('option');
    option.value = l.toolId;
    option.textContent = l.toolName;
    reportTool.append(option);
  });
  reportTool.value = String(loan.toolId);
  reportCard.hidden = false;
  reportCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
  reportNote.focus();
}

function closeReport() {
  reportForm.reset();
  photoData = null;
  reportPreview.hidden = true;
  reportError.textContent = '';
  reportCard.hidden = true;
}

reportPhoto.addEventListener('change', () => {
  reportError.textContent = '';
  photoData = null;
  reportPreview.hidden = true;
  const file = reportPhoto.files[0];
  if (!file) return;

  // Checked here for a quick message; the server checks again (size and real file type)
  if (file.size > MAX_PHOTO_BYTES) {
    reportError.textContent = 'The photo must be 1 MB or smaller.';
    reportPhoto.value = '';
    return;
  }
  const reader = new FileReader();
  reader.addEventListener('load', () => {
    photoData = reader.result;
    reportPreview.src = photoData;
    reportPreview.hidden = false;
  });
  reader.readAsDataURL(file);
});

document.querySelector('#report-cancel').addEventListener('click', closeReport);

reportForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const note = reportNote.value.trim();
  if (note.length < 3) {
    reportError.textContent = 'Please tell us what is wrong (at least 3 characters).';
    return;
  }
  try {
    reportError.textContent = '';
    const body = { note };
    if (photoData) body.photo = photoData;
    const result = await sendJson(`/tools/${reportTool.value}/report`, 'POST', body);
    showMessage(`Thanks, the committee knows ${result.tool.name} is damaged${result.report.hasPhoto ? ' and has your photo' : ''}.`);
    closeReport();
    loadLoans();
  } catch (error) {
    reportError.textContent = error.message;
  }
});

// ---------------- Bookings ----------------
const bookingsList = document.querySelector('#bookings-list');

function makeBookingRow(booking) {
  const row = document.createElement('li');
  row.className = 'row';

  const icon = document.createElement('span');
  icon.className = 'row__icon';
  icon.append(createIcon('calendar'));

  const body = document.createElement('div');
  body.className = 'row__body';
  const title = document.createElement('p');
  title.className = 'row__title';
  title.textContent = booking.toolName;
  const meta = document.createElement('p');
  meta.className = 'row__meta';
  meta.textContent = `${shortDate.format(parseDay(booking.startDate))} – ${shortDate.format(parseDay(booking.endDate))}`;
  body.append(title, meta);

  const actions = document.createElement('div');
  actions.className = 'loan-actions';
  actions.append(makeBadge(booking.status));

  if (booking.status === 'active') {
    const cancelButton = document.createElement('button');
    cancelButton.type = 'button';
    cancelButton.className = 'btn btn--ghost btn--sm';
    cancelButton.textContent = 'Cancel';
    cancelButton.setAttribute('aria-label', `Cancel booking of ${booking.toolName}`);
    cancelButton.addEventListener('click', () => cancelBooking(booking));
    actions.append(cancelButton);
  }

  row.append(icon, body, actions);
  return row;
}

function showBookings(bookings) {
  // Hide old cancelled or collected bookings
  const shown = bookings.filter((b) => b.status === 'active' || b.endDate >= todayText());
  bookingsList.replaceChildren();
  if (shown.length === 0) {
    bookingsList.append(emptyMessage('No bookings', 'Book a tool for later from the tools page.'));
  }
  shown.forEach((booking) => bookingsList.append(makeBookingRow(booking)));
  document.querySelector('#bookings-count').textContent = `${shown.filter((b) => b.status === 'active').length} booked`;
}

async function cancelBooking(booking) {
  try {
    await apiRequest(`/reservations/${booking.id}/cancel`, { method: 'PATCH' });
    showMessage(`Booking of ${booking.toolName} cancelled.`);
    loadLoans();
  } catch (error) {
    showMessage(error.message, true);
  }
}

// ---------------- Fines ----------------
const finesList = document.querySelector('#fines-list');

function showFines(result) {
  const { rules, fines } = result;
  document.querySelector('#fine-rules').textContent = `${rules.perDay} ${rules.currency} a day late, up to ${rules.max} ${rules.currency}`;

  finesList.replaceChildren();
  if (fines.length === 0) {
    finesList.append(emptyMessage('No fines', 'Return tools on time and it stays that way.'));
  }
  fines.forEach((fine) => {
    const row = document.createElement('li');
    row.className = 'row';
    const icon = document.createElement('span');
    icon.className = 'row__icon';
    icon.append(createIcon('alert'));
    const body = document.createElement('div');
    body.className = 'row__body';
    const title = document.createElement('p');
    title.className = 'row__title';
    title.textContent = `${fine.amount} EGP · ${fine.toolName}`;
    const meta = document.createElement('p');
    meta.className = 'row__meta';
    meta.textContent = `${fine.daysLate} day(s) late${fine.note ? ' · ' + fine.note : ''}`;
    body.append(title, meta);
    row.append(icon, body, makeBadge(fine.status));
    finesList.append(row);
  });

  // Banner: unpaid fines stop you from borrowing or booking
  const unpaid = fines.filter((f) => f.status === 'unpaid').reduce((sum, f) => sum + f.amount, 0);
  const banner = document.querySelector('#fine-banner');
  banner.hidden = unpaid === 0;
  document.querySelector('#fine-banner-text').textContent =
    `You owe ${unpaid} EGP in late fines. You cannot borrow or book tools until you pay the garden committee.`;
}

async function loadLoans() {
  try {
    const loans = await apiRequest('/loans');
    showLoans(loans);
        funCheckLoans(loans);
  } catch (error) {
    activeList.replaceChildren(emptyMessage('Could not load your loans', error.message));
  }
  try {
    showBookings(await apiRequest('/reservations'));
  } catch (error) {
    bookingsList.replaceChildren(emptyMessage('Could not load your bookings', error.message));
  }
  try {
    showFines(await apiRequest('/fines'));
  } catch (error) {
    finesList.replaceChildren(emptyMessage('Could not load your fines', error.message));
  }
  startCountdowns();
}

if (pageAllowed) {
  loadLoans();
}
