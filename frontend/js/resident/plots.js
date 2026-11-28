// Browse plots (owner: Moaaz)
// GET /api/plots

const plotsGrid = document.querySelector('#plots-grid');
const plotSearch = document.querySelector('#plot-search');
const plotsCount = document.querySelector('#plots-count');

let allPlots = [];
let chosenStatus = '';

// Every plot has its own photo: frontend/img/plots/<label>.jpg (e.g. a-01.jpg).
// A new plot with no photo yet shows default.jpg; if that is missing too, a drawing of its bed.
const BED_DRAWINGS = [['north', 'north'], ['east', 'east'], ['south', 'south'], ['shed', 'shed']];

function bedDrawing(plot) {
  const where = plot.location.toLowerCase();
  const match = BED_DRAWINGS.find(([word]) => where.includes(word));
  return match ? match[1] : 'default';
}

function makePlotPicture(plot) {
  const img = document.createElement('img');
  img.className = 'plot-pic';
  img.alt = '';
  img.loading = 'lazy';
  const fallbacks = ['../img/plots/default.jpg', `../img/plots/${bedDrawing(plot)}.svg`];
  img.onerror = () => {
    const next = fallbacks.shift();
    if (next) img.src = next;
    else img.onerror = null;
  };
  img.src = `../img/plots/${plot.label.toLowerCase()}.jpg`;
  return img;
}

const STATUS_NOTE = { assigned: 'Already taken this season', maintenance: 'Closed for maintenance' };

function makePlotCard(plot) {
  const card = document.createElement('article');
  card.className = `tile plot-card plot-card--${plot.status}`;

  const picture = document.createElement('div');
  picture.className = 'plot-card__pic';
  const tag = document.createElement('span');
  tag.className = 'plot-card__tag';
  tag.textContent = plot.label;
  picture.append(makePlotPicture(plot), tag);

  const body = document.createElement('div');
  body.className = 'plot-card__body';

  const head = document.createElement('div');
  head.className = 'plot-card__head';
  const title = document.createElement('h3');
  title.className = 'tile__title';
  title.textContent = `Plot ${plot.label}`;
  head.append(title, makeBadge(plot.status));

  const location = document.createElement('p');
  location.className = 'row__meta';
  location.textContent = plot.location;

  const size = document.createElement('p');
  size.className = 'plot-card__size';
  size.append(createIcon('grid'), document.createTextNode(` ${plot.size}`));

  body.append(head, location, size);

  if (plot.status === 'available') {
    const apply = document.createElement('a');
    apply.className = 'btn btn--primary btn--sm';
    apply.href = 'applications.html#new';
    apply.textContent = 'Apply for this plot';
    apply.setAttribute('aria-label', `Apply for plot ${plot.label}`);
    body.append(apply);
  } else {
    const note = document.createElement('p');
    note.className = 'plot-card__note';
    note.textContent = STATUS_NOTE[plot.status] || statusText(plot.status);
    body.append(note);
  }

  card.append(picture, body);
  return card;
}

function showPlots() {
  const search = plotSearch.value.trim().toLowerCase();

  const shown = allPlots.filter((plot) => {
    const statusMatches = chosenStatus === '' || plot.status === chosenStatus;
    const textMatches = `${plot.label} ${plot.location}`.toLowerCase().includes(search);
    return statusMatches && textMatches;
  });

  plotsGrid.replaceChildren();
  if (shown.length === 0) {
    plotsGrid.append(emptyMessage('No plots found', 'Try another filter or search.'));
  }
  shown.forEach((plot) => plotsGrid.append(makePlotCard(plot)));

  const free = allPlots.filter((p) => p.status === 'available').length;
  plotsCount.textContent = `Showing ${shown.length} of ${allPlots.length} plots · ${free} available`;

  // Numbers on the filter buttons
  document.querySelectorAll('#status-chips [data-count]').forEach((count) => {
    const status = count.dataset.count;
    count.textContent = status === '' ? allPlots.length : allPlots.filter((p) => p.status === status).length;
  });
}

async function loadPlots() {
  try {
    allPlots = await apiRequest('/plots');
    showPlots();
  } catch (error) {
    plotsGrid.replaceChildren(emptyMessage('Could not load plots', error.message));
  }
}

// Filter buttons: All / Available / Assigned / Maintenance
document.querySelectorAll('#status-chips .chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#status-chips .chip').forEach((c) => c.setAttribute('aria-pressed', 'false'));
    chip.setAttribute('aria-pressed', 'true');
    chosenStatus = chip.dataset.status;
    showPlots();
  });
});

plotSearch.addEventListener('input', showPlots);

if (pageAllowed) {
  loadPlots();
}
