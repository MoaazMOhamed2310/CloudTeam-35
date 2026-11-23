// Tool inventory (owner: Mayan)
// GET   /api/tools
// GET   /api/loans                 to show who borrowed each tool
// POST  /api/tools                 { name, category, condition }
// PATCH /api/tools/:id             { name, category, condition }
// GET   /api/loans/overdue         tools that were not returned on time
// GET   /api/reservations          every booking
// PATCH /api/reservations/:id/cancel
// GET   /api/damage-reports        every damage report
// GET   /api/damage-reports/:id/photo   the photo, read from S3
// GET   /api/fines                 every fine
// PATCH /api/fines/:id/pay         mark a fine as paid
// PATCH /api/fines/:id/waive       { reason }  cancel a fine

const toolForm = document.querySelector('#tool-form');
const toolIdInput = document.querySelector('#tool-id');
const nameInput = document.querySelector('#tool-name');
const categoryInput = document.querySelector('#tool-category-input');
const conditionInput = document.querySelector('#tool-condition');
const submitButton = document.querySelector('#tool-submit');
const cancelButton = document.querySelector('#tool-cancel');
const formMessage = document.querySelector('#tool-form-error');
const toolsBody = document.querySelector('#tools-body');
const toolSearch = document.querySelector('#tool-search');

let allTools = [];
let allLoans = [];

function borrowerOf(tool) {
  const loan = allLoans.find((l) => l.toolId === tool.id && l.status === 'on_loan');
  return loan ? loan.userName : '–';
}

function showTools() {
  const search = toolSearch.value.trim().toLowerCase();
  const shown = allTools.filter((tool) => `${tool.name} ${tool.category}`.toLowerCase().includes(search));

  toolsBody.replaceChildren();
  if (shown.length === 0) {
    toolsBody.append(emptyRow(5, 'No tools found', 'Try another search.'));
  }
  shown.forEach((tool) => {
    const nameCell = document.createElement('td');
    nameCell.dataset.label = 'Tool';
    const name = document.createElement('span');
    name.className = 'table__strong';
    name.textContent = tool.name;
    const category = document.createElement('span');
    category.className = 'table__sub';
    category.textContent = tool.category;
    nameCell.append(name, category);

    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'btn btn--outline btn--sm';
    editButton.textContent = 'Edit';
    editButton.setAttribute('aria-label', `Edit ${tool.name}`);
    editButton.addEventListener('click', () => startEditing(tool));
    const actions = document.createElement('td');
    actions.className = 'table__actions';
    actions.append(editButton);

    const row = document.createElement('tr');
    row.append(
      nameCell,
      makeCell('Condition', makeBadge(tool.condition)),
      makeCell('Status', makeBadge(tool.status)),
      makeCell('Borrowed by', borrowerOf(tool)),
      actions
    );
    toolsBody.append(row);
  });

  const onLoan = allTools.filter((t) => t.status === 'on_loan').length;
  document.querySelector('#tools-count').textContent = `${allTools.length} tools · ${onLoan} on loan`;
}

// ---------------- Add / edit form ----------------
function startEditing(tool) {
  toolIdInput.value = tool.id;
  nameInput.value = tool.name;
  categoryInput.value = tool.category;
  conditionInput.value = tool.condition;
  document.querySelector('#form-title').textContent = `Edit ${tool.name}`;
  submitButton.textContent = 'Save changes';
  cancelButton.hidden = false;
}

function stopEditing() {
  toolForm.reset();
  toolIdInput.value = '';
  document.querySelector('#form-title').textContent = 'Add a tool';
  submitButton.textContent = 'Add tool';
  cancelButton.hidden = true;
  formMessage.textContent = '';
}

cancelButton.addEventListener('click', stopEditing);

toolForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = {
    name: nameInput.value.trim(),
    category: categoryInput.value.trim(),
    condition: conditionInput.value
  };

  if (!data.name || !data.category) {
    formMessage.textContent = 'Please enter the tool name and category.';
    return;
  }

  try {
    if (toolIdInput.value) {
      await sendJson(`/tools/${toolIdInput.value}`, 'PATCH', data);
      showMessage(`${data.name} updated.`);
    } else {
      await sendJson('/tools', 'POST', data);
      showMessage(`${data.name} added to the inventory.`);
    }
    stopEditing();
    loadTools();
  } catch (error) {
    formMessage.textContent = error.message;
  }
});

// ---------------- Overdue loans and bookings ----------------
const overdueBody = document.querySelector('#overdue-body');
const bookingsBody = document.querySelector('#bookings-body');

function showOverdue(loans) {
  overdueBody.replaceChildren();
  if (loans.length === 0) {
    overdueBody.append(emptyRow(5, 'No late tools'));
  }
  loans.forEach((loan) => {
    const row = document.createElement('tr');
    row.append(
      makeCell('Tool', loan.toolName),
      makeCell('Borrowed by', loan.userName),
      makeCell('Due', shortDate.format(parseDay(loan.dueDate))),
      makeCell('Late by', makeCountdown(loan.dueDate)),
      makeCell('Fine so far', `${loan.fineSoFar} EGP`)
    );
    overdueBody.append(row);
  });
  startCountdowns();
}

// ---------------- Damage reports ----------------
const damageBody = document.querySelector('#damage-body');

function showDamageReports(reports) {
  damageBody.replaceChildren();
  if (reports.length === 0) {
    damageBody.append(emptyRow(5, 'No damage reports'));
  }
  reports.forEach((report) => {
    const photoCell = document.createElement('div');
    if (report.hasPhoto) {
      const view = document.createElement('button');
      view.type = 'button';
      view.className = 'btn btn--ghost btn--sm';
      view.textContent = 'View photo';
      view.setAttribute('aria-label', `View the photo of ${report.toolName}`);
      view.addEventListener('click', () => showPhoto(report, photoCell));
      photoCell.append(view);
    } else {
      photoCell.textContent = 'No photo';
    }

    const row = document.createElement('tr');
    row.append(
      makeCell('Tool', report.toolName),
      makeCell('Reported by', report.userName),
      makeCell('What is wrong', report.note),
      makeCell('Date', shortDate.format(new Date(report.createdAt))),
      makeCell('Photo', photoCell)
    );
    damageBody.append(row);
  });
}

async function showPhoto(report, cell) {
  try {
    const photo = await apiRequest(`/damage-reports/${report.id}/photo`);
    const image = document.createElement('img');
    image.className = 'damage-photo';
    image.alt = `Damage photo of ${report.toolName}`;
    image.src = `data:${photo.contentType};base64,${photo.data}`;
    cell.replaceChildren(image);
  } catch (error) {
    showMessage(error.message, true);
  }
}

// ---------------- Fines ----------------
const finesBody = document.querySelector('#fines-body');

function showFines(result) {
  const { rules, fines } = result;
  document.querySelector('#fine-rules').textContent = `${rules.perDay} ${rules.currency} a day, up to ${rules.max} ${rules.currency}`;

  finesBody.replaceChildren();
  if (fines.length === 0) {
    finesBody.append(emptyRow(6, 'No fines yet'));
  }
  fines.forEach((fine) => {
    const actions = document.createElement('div');
    actions.className = 'loan-actions';
    if (fine.status === 'unpaid') {
      const pay = document.createElement('button');
      pay.type = 'button';
      pay.className = 'btn btn--primary btn--sm';
      pay.textContent = 'Mark paid';
      pay.setAttribute('aria-label', `Mark ${fine.userName}'s fine as paid`);
      pay.addEventListener('click', () => payFine(fine));

      const reason = document.createElement('input');
      reason.className = 'input input--sm';
      reason.placeholder = 'Reason to waive';
      reason.maxLength = 200;
      reason.setAttribute('aria-label', `Reason to waive ${fine.userName}'s fine`);

      const waive = document.createElement('button');
      waive.type = 'button';
      waive.className = 'btn btn--ghost btn--sm';
      waive.textContent = 'Waive';
      waive.setAttribute('aria-label', `Waive ${fine.userName}'s fine`);
      waive.addEventListener('click', () => waiveFine(fine, reason.value));

      actions.append(pay, reason, waive);
    } else if (fine.note) {
      actions.textContent = fine.note;
    }

    const row = document.createElement('tr');
    row.append(
      makeCell('Resident', fine.userName),
      makeCell('Tool', fine.toolName),
      makeCell('Days late', String(fine.daysLate)),
      makeCell('Amount', `${fine.amount} EGP`),
      makeCell('Status', makeBadge(fine.status)),
      makeCell('Actions', actions)
    );
    finesBody.append(row);
  });

  const unpaid = fines.filter((f) => f.status === 'unpaid').reduce((sum, f) => sum + f.amount, 0);
  document.querySelector('#fines-total').textContent = `${fines.length} fines · ${unpaid} EGP unpaid`;
}

async function payFine(fine) {
  try {
    await apiRequest(`/fines/${fine.id}/pay`, { method: 'PATCH' });
    showMessage(`${fine.userName}'s fine of ${fine.amount} EGP marked as paid.`);
    loadTools();
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function waiveFine(fine, reason) {
  if (reason.trim().length < 3) {
    showMessage('Please write a reason (at least 3 characters) before waiving a fine.', true);
    return;
  }
  try {
    await sendJson(`/fines/${fine.id}/waive`, 'PATCH', { reason: reason.trim() });
    showMessage(`${fine.userName}'s fine was waived.`);
    loadTools();
  } catch (error) {
    showMessage(error.message, true);
  }
}

function showBookings(bookings) {
  const shown = bookings.filter((b) => b.endDate >= todayText());
  bookingsBody.replaceChildren();
  if (shown.length === 0) {
    bookingsBody.append(emptyRow(5, 'No upcoming bookings'));
  }
  shown.forEach((booking) => {
    const actions = document.createElement('div');
    if (booking.status === 'active') {
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn btn--ghost btn--sm';
      cancel.textContent = 'Cancel';
      cancel.setAttribute('aria-label', `Cancel ${booking.userName}'s booking of ${booking.toolName}`);
      cancel.addEventListener('click', () => cancelBooking(booking));
      actions.append(cancel);
    }
    const row = document.createElement('tr');
    row.append(
      makeCell('Tool', booking.toolName),
      makeCell('Booked by', booking.userName),
      makeCell('Dates', `${shortDate.format(parseDay(booking.startDate))} – ${shortDate.format(parseDay(booking.endDate))}`),
      makeCell('Status', makeBadge(booking.status)),
      makeCell('Actions', actions)
    );
    bookingsBody.append(row);
  });
}

async function cancelBooking(booking) {
  try {
    await apiRequest(`/reservations/${booking.id}/cancel`, { method: 'PATCH' });
    showMessage(`Booking of ${booking.toolName} cancelled.`);
    loadTools();
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function loadTools() {
  try {
    allTools = await apiRequest('/tools');
    allLoans = await apiRequest('/loans');
    showTools();
  } catch (error) {
    toolsBody.replaceChildren(emptyRow(5, 'Could not load tools', error.message));
  }
  try {
    showOverdue(await apiRequest('/loans/overdue'));
    showFines(await apiRequest('/fines'));
    showDamageReports(await apiRequest('/damage-reports'));
    showBookings(await apiRequest('/reservations'));
  } catch (error) {
    overdueBody.replaceChildren(emptyRow(5, 'Could not load overdue loans', error.message));
  }
}

toolSearch.addEventListener('input', showTools);

if (pageAllowed) {
  loadTools();
}
