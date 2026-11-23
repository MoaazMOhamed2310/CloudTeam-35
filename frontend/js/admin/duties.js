// Plan watering duties (owner: Mahmoud)
// GET   /api/duties?status=          all duties (admin), each with rain info
// POST  /api/duties                  { plotId, userId, dutyDate }
// PATCH /api/duties/:id              { userId } | { dutyDate } | { status: "cancelled" }
// PATCH /api/duties/:id/complete     (see duties-shared.js)
// From auth-service: GET /api/plots, GET /api/users?role=resident, GET /api/applications

const dutyForm = document.querySelector('#duty-form');
const plotSelect = document.querySelector('#duty-plot');
const userSelect = document.querySelector('#duty-user');
const dateInput = document.querySelector('#duty-date');
const formError = document.querySelector('#duty-form-error');
const statusFilter = document.querySelector('#status-filter');
const dutiesBody = document.querySelector('#duties-body');

let residents = [];
let plotHolders = {};   // plotId -> userId of the resident who was given that plot

function addOption(select, value, text) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = text;
  select.append(option);
}

// The date picker allows today up to 60 days ahead (the server checks the same rule)
function setDateLimits(input) {
  const today = todayText();
  const last = new Date();
  last.setDate(last.getDate() + 60);
  input.min = today;
  input.max = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
}

// ---------------- The "New duty" form ----------------
async function loadChoices() {
  // These come from auth-service. If it is down, the form says so; the list below still works.
  try {
    const [plots, users, applications] = await Promise.all([
      apiRequest('/plots'),
      apiRequest('/users?role=resident'),
      apiRequest('/applications')
    ]);
    residents = users;

    applications
      .filter((app) => app.status === 'approved' && app.assignedPlotId)
      .forEach((app) => { plotHolders[app.assignedPlotId] = app.userId; });

    plotSelect.replaceChildren();
    addOption(plotSelect, '', 'Choose a plot');
    plots.filter((plot) => plot.status !== 'maintenance').forEach((plot) => {
      addOption(plotSelect, plot.id, `${plot.label} · ${plot.location} (${statusText(plot.status)})`);
    });

    userSelect.replaceChildren();
    addOption(userSelect, '', 'Choose a resident');
    residents.forEach((user) => addOption(userSelect, user.id, user.name));
  } catch (error) {
    plotSelect.replaceChildren();
    addOption(plotSelect, '', 'Could not load plots');
    userSelect.replaceChildren();
    addOption(userSelect, '', 'Could not load residents');
    formError.textContent = `Plots and residents come from the sign-in service, which is not answering: ${error.message}`;
  }
}

// Picking an assigned plot picks the resident who holds it (the admin can still change it)
plotSelect.addEventListener('change', () => {
  const holder = plotHolders[plotSelect.value];
  if (holder) userSelect.value = String(holder);
});

dutyForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  formError.textContent = '';

  if (!plotSelect.value || !userSelect.value || !dateInput.value) {
    formError.textContent = 'Choose a plot, a resident and a day.';
    return;
  }

  try {
    const duty = await sendJson('/duties', 'POST', {
      plotId: Number(plotSelect.value),
      userId: Number(userSelect.value),
      dutyDate: dateInput.value
    });
    showMessage(`${duty.userName} will water ${duty.plotLabel} on ${shortDate.format(parseDay(duty.dutyDate))}.`);
    dutyForm.reset();
    loadDuties();
  } catch (error) {
    formError.textContent = error.message;
  }
});

// ---------------- The duties table ----------------
async function changeDuty(duty, changes, doneText) {
  try {
    await sendJson(`/duties/${duty.id}`, 'PATCH', changes);
    showMessage(doneText);
  } catch (error) {
    showMessage(error.message, true);
  }
  loadDuties();
}

function makeActions(duty) {
  const box = document.createElement('div');
  box.className = 'duty-actions';
  if (duty.status !== 'pending') return box;

  // Give the duty to someone else
  const who = document.createElement('select');
  who.className = 'select select--sm';
  who.setAttribute('aria-label', `Resident for plot ${duty.plotLabel} on ${duty.dutyDate}`);
  residents.forEach((user) => addOption(who, user.id, user.name));
  if (!residents.some((user) => user.id === duty.userId)) addOption(who, duty.userId, duty.userName);
  who.value = String(duty.userId);
  who.addEventListener('change', () => {
    changeDuty(duty, { userId: Number(who.value) }, `Duty given to ${who.selectedOptions[0].textContent}.`);
  });

  // Move it to another day
  const day = document.createElement('input');
  day.type = 'date';
  day.className = 'input input--sm';
  day.value = duty.dutyDate;
  setDateLimits(day);
  day.setAttribute('aria-label', `Day for plot ${duty.plotLabel}`);
  day.addEventListener('change', () => {
    if (day.value) changeDuty(duty, { dutyDate: day.value }, 'Duty moved.');
  });

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'btn btn--ghost btn--sm';
  cancel.textContent = 'Cancel';
  cancel.setAttribute('aria-label', `Cancel the duty for plot ${duty.plotLabel} on ${duty.dutyDate}`);
  cancel.addEventListener('click', () => changeDuty(duty, { status: 'cancelled' }, 'Duty cancelled.'));

  box.append(who, day, cancel);

  // An admin can also tick a duty that is due (for example when the resident told them by phone)
  if (dutyGroup(duty) !== 'upcoming') {
    const done = document.createElement('button');
    done.type = 'button';
    done.className = 'btn btn--outline btn--sm';
    done.textContent = 'Mark done';
    done.addEventListener('click', async () => {
      try {
        await completeDuty(duty);
      } catch (error) {
        showMessage(error.message, true);
      }
      loadDuties();
    });
    box.append(done);
  }
  return box;
}

function weatherText(duty) {
  if (!duty.rain) return '–';
  return duty.rain.rainExpected ? `Rain ${duty.rain.rainChance}% · optional` : `${duty.rain.description} · ${duty.rain.rainChance}% rain`;
}

function showDuties(duties) {
  dutiesBody.replaceChildren();
  if (duties.length === 0) {
    dutiesBody.append(emptyRow(6, 'No duties here', 'Use the form to plan one.'));
  }

  duties.forEach((duty) => {
    const row = document.createElement('tr');
    if (dutyGroup(duty) === 'overdue') row.className = 'duty-row--overdue';

    const dayCell = document.createElement('span');
    dayCell.className = 'table__strong';
    dayCell.textContent = shortDate.format(parseDay(duty.dutyDate));
    const relative = document.createElement('span');
    relative.className = 'table__sub';
    relative.textContent = relativeDay(parseDay(duty.dutyDate));
    const dayBox = document.createElement('span');
    dayBox.append(dayCell, relative);

    const status = dutyGroup(duty) === 'overdue' ? 'overdue' : duty.status;

    row.append(
      makeCell('Day', dayBox),
      makeCell('Plot', duty.plotLabel),
      makeCell('Resident', duty.userName),
      makeCell('Weather', weatherText(duty)),
      makeCell('Status', makeBadge(status)),
      makeCell('Actions', makeActions(duty))
    );
    row.lastChild.className = 'table__actions';
    dutiesBody.append(row);
  });
}

async function loadDuties() {
  try {
    const query = statusFilter.value ? `?status=${statusFilter.value}` : '';
    const duties = await apiRequest(`/duties${query}`);
    showDuties(duties);
    const overdue = duties.filter((duty) => dutyGroup(duty) === 'overdue').length;
    document.querySelector('#duties-count').textContent =
      `${duties.length} dut${duties.length === 1 ? 'y' : 'ies'}${overdue ? ` · ${overdue} overdue` : ''}`;
  } catch (error) {
    dutiesBody.replaceChildren(emptyRow(6, 'Could not load duties', error.message));
  }
}

if (pageAllowed) {
  setDateLimits(dateInput);
  statusFilter.addEventListener('change', loadDuties);
  loadForecastInto(document.querySelector('#forecast'));
  loadChoices().then(loadDuties);
}
