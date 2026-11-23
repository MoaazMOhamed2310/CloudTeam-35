// My watering duties (owner: Mahmoud)
// GET   /api/duties                  my duties, each with rain info
// GET   /api/duties/forecast         7-day forecast
// PATCH /api/duties/:id/complete     mark a duty done   (see duties-shared.js)

const groupsBox = document.querySelector('#duties-groups');
const showDone = document.querySelector('#show-done');

let myDuties = [];

function showMyDuties() {
  const open = showDutyGroups(groupsBox, myDuties, async (duty) => {
    try {
      await completeDuty(duty);
      await loadDuties();
    } catch (error) {
      showMessage(error.message, true);
      showMyDuties();   // turn the tick button back on
    }
  }, showDone.checked);
  document.querySelector('#duties-open').textContent = `${open} open`;
}

async function loadDuties() {
  try {
    myDuties = await apiRequest('/duties');
    showMyDuties();
  } catch (error) {
    groupsBox.replaceChildren(emptyMessage('Could not load your duties', error.message));
  }
}

if (pageAllowed) {
  showDone.addEventListener('change', showMyDuties);
  loadForecastInto(document.querySelector('#forecast'));
  loadDuties();
}
