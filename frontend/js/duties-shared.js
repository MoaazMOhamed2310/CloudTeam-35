// Watering duties list and the 7-day forecast (owner: Mahmoud)
// Used on three pages: resident/dashboard.html, resident/duties.html and admin/duties.html.
// Loaded after config.js, api.js and common.js.
// PATCH /api/duties/:id/complete
// GET   /api/duties/forecast

// Mark one duty as done. The backend checks it is really yours (404 otherwise).
async function completeDuty(duty) {
  const updated = await sendJson(`/duties/${duty.id}/complete`, 'PATCH');
  showMessage(`Thanks! ${updated.plotLabel} is marked as watered.`);
  return updated;
}

// Which group a duty belongs to
function dutyGroup(duty) {
  if (duty.status !== 'pending') return 'done';
  const days = daysFromToday(parseDay(duty.dutyDate));
  if (days < 0) return 'overdue';
  if (days === 0) return 'today';
  return 'upcoming';
}

// One duty as a row: icon, plot and day, and the round tick button
function makeDutyRow(duty, onComplete) {
  const group = dutyGroup(duty);
  const row = document.createElement('li');
  row.className = 'row';
  if (group === 'overdue') row.classList.add('row--overdue');
  if (group === 'done') row.classList.add('row--done');

  const icon = document.createElement('span');
  icon.className = 'row__icon';
  icon.append(createIcon(duty.optional ? 'rain' : 'drop'));

  const body = document.createElement('div');
  body.className = 'row__body';
  const title = document.createElement('p');
  title.className = 'row__title';
  // Admins see everyone's duties, so show whose duty it is
  title.textContent = currentUser.role === 'admin' ? `Plot ${duty.plotLabel} · ${duty.userName}` : `Water plot ${duty.plotLabel}`;

  const meta = document.createElement('p');
  meta.className = 'row__meta';
  let metaText = `${relativeDay(parseDay(duty.dutyDate))} · ${shortDate.format(parseDay(duty.dutyDate))}`;
  if (duty.status === 'completed') metaText += ' · Done';
  if (duty.status === 'cancelled') metaText += ' · Cancelled';
  if (group === 'overdue') metaText += ' · Not done yet';
  if (duty.optional) metaText += ` · Rain expected (${duty.rain.rainChance}%), optional`;
  meta.textContent = metaText;
  body.append(title, meta);

  // The tick works only for open duties whose day has come (the server checks the same rule)
  const check = document.createElement('button');
  check.type = 'button';
  check.className = 'check';
  check.append(createIcon('check'));
  const canComplete = duty.status === 'pending' && group !== 'upcoming';
  check.disabled = !canComplete;
  if (duty.status === 'completed') {
    check.setAttribute('aria-label', `Plot ${duty.plotLabel} watered`);
  } else if (group === 'upcoming') {
    check.setAttribute('aria-label', `Plot ${duty.plotLabel}: you can tick this on its day`);
    check.title = 'You can tick this on its day';
    check.classList.add('check--later');
  } else {
    check.setAttribute('aria-label', `Mark plot ${duty.plotLabel} as watered`);
  }
  if (canComplete) {
    check.addEventListener('click', () => {
      check.disabled = true;
      onComplete(duty);
    });
  }

  row.append(icon, body);
  if (duty.status !== 'cancelled') row.append(check);
  return row;
}

// Show duties in groups (Overdue, Today, Coming up, Done) inside "container".
// "onComplete(duty)" runs when the tick is clicked. Returns how many duties are still open.
function showDutyGroups(container, duties, onComplete, showDone = true) {
  container.replaceChildren();

  const groups = [
    ['overdue', 'Overdue', true],
    ['today', 'Today', false],
    ['upcoming', 'Coming up', false],
    ['done', 'Done and cancelled', false]
  ];

  let shown = 0;
  groups.forEach(([key, label, danger]) => {
    if (key === 'done' && !showDone) return;
    let list = duties.filter((duty) => dutyGroup(duty) === key);
    if (key === 'done') {
      list = list.slice().reverse().slice(0, 10);   // newest done first, at most 10
    }
    if (list.length === 0) return;

    const heading = document.createElement('p');
    heading.className = danger ? 'group-label group-label--danger' : 'group-label';
    heading.textContent = `${label} (${list.length})`;
    const rows = document.createElement('ul');
    rows.className = 'rows';
    list.forEach((duty) => rows.append(makeDutyRow(duty, onComplete)));
    container.append(heading, rows);
    shown += list.length;
  });

  if (shown === 0) {
    container.append(emptyMessage('No watering duties', 'The garden committee has not given you a duty yet.'));
  }
  return duties.filter((duty) => duty.status === 'pending').length;
}

// ---------- 7-day forecast strip ----------
function makeForecastDay(day) {
  const item = document.createElement('li');
  item.className = day.rainExpected ? 'forecast__day forecast__day--rain' : 'forecast__day';

  const name = document.createElement('span');
  name.className = 'forecast__name';
  const days = daysFromToday(parseDay(day.date));
  name.textContent = days === 0 ? 'Today' : parseDay(day.date).toLocaleDateString('en-GB', { weekday: 'short' });

  const date = document.createElement('span');
  date.className = 'forecast__date';
  date.textContent = shortDate.format(parseDay(day.date));

  const icon = document.createElement('span');
  icon.className = 'forecast__icon';
  icon.append(createIcon(day.rainExpected ? 'rain' : 'sun'));

  const temp = document.createElement('span');
  temp.className = 'forecast__temp';
  temp.textContent = `${day.tempMin}° – ${day.tempMax}°`;

  const rain = document.createElement('span');
  rain.className = 'forecast__rain';
  rain.textContent = `${day.rainChance}% rain`;

  item.title = day.description;
  item.setAttribute('aria-label', `${name.textContent} ${date.textContent}: ${day.description}, ${day.tempMin} to ${day.tempMax} degrees, ${day.rainChance}% chance of rain${day.rainExpected ? ', watering optional' : ''}`);
  item.append(name, date, icon, temp, rain);
  return item;
}

// Load the forecast into an <ol>. If the weather service is down, say so and carry on.
async function loadForecastInto(list) {
  try {
    const days = await apiRequest('/duties/forecast');
    list.replaceChildren(...days.map(makeForecastDay));
  } catch (error) {
    const item = document.createElement('li');
    item.append(emptyMessage('Forecast unavailable', 'Could not reach the weather service. Water as planned.'));
    list.replaceChildren(item);
  }
}
