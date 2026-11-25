// Audit log (owner: Mahmoud)
// GET /api/audit-logs            newest 300 rows (admin)
// GET /api/audit-logs?action=    only one area, e.g. "duty" or "login"
// The log text is shown with textContent, never innerHTML (a resident's name could contain HTML).

const logBody = document.querySelector('#log-body');
const logSearch = document.querySelector('#log-search');
const filterButtons = document.querySelectorAll('#log-filters .chip');

let logs = [];
let area = '';

const timeFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// Failed and blocked sign-ins are what an admin should notice first
function isWarning(action) {
  return action === 'login.failed' || action === 'login.blocked';
}

function showLogs() {
  const search = logSearch.value.trim().toLowerCase();
  const shown = logs.filter((log) => !search
    || log.userName.toLowerCase().includes(search)
    || log.details.toLowerCase().includes(search)
    || log.action.includes(search));

  logBody.replaceChildren();
  if (shown.length === 0) {
    logBody.append(emptyRow(4, 'Nothing found', 'Try another search or area.'));
  }

  shown.forEach((log) => {
    const row = document.createElement('tr');
    if (isWarning(log.action)) row.className = 'log-row--warning';

    const action = document.createElement('code');
    action.className = 'log-action';
    action.textContent = log.action;

    row.append(
      makeCell('When', timeFormat.format(new Date(log.timestamp))),
      makeCell('Who', log.userName),
      makeCell('Action', action),
      makeCell('Details', log.details)
    );
    logBody.append(row);
  });

  const warnings = shown.filter((log) => isWarning(log.action)).length;
  document.querySelector('#log-count').textContent =
    `${shown.length} entr${shown.length === 1 ? 'y' : 'ies'}${warnings ? ` · ${warnings} failed or blocked sign-ins` : ''}`;
}

async function loadLogs() {
  try {
    logs = await apiRequest(area ? `/audit-logs?action=${area}` : '/audit-logs');
    showLogs();
  } catch (error) {
    logBody.replaceChildren(emptyRow(4, 'Could not load the audit log', error.message));
  }
}

if (pageAllowed) {
  filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      filterButtons.forEach((b) => b.setAttribute('aria-pressed', 'false'));
      button.setAttribute('aria-pressed', 'true');
      area = button.dataset.action;
      loadLogs();
    });
  });
  logSearch.addEventListener('input', showLogs);
  loadLogs();
}
