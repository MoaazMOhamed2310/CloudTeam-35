// Browse, borrow and book tools (owner: Mayan)
// GET  /api/tools
// POST /api/tools/:id/checkout       { days }
// GET  /api/tools/:id/reservations   booked dates of one tool
// POST /api/tools/:id/reservations   { startDate, endDate }

const toolsGrid = document.querySelector('#tools-grid');
const toolSearch = document.querySelector('#tool-search');
const categorySelect = document.querySelector('#tool-category');
const statusTabs = document.querySelectorAll('.tool-tab');

let allTools = [];
let statusFilter = 'all';

// Each tool shows a photo from frontend/img/tools/<name>.jpg.
// If that photo is not there yet, the drawing <name>.svg is shown instead.
const TOOL_PICTURES = [
  ['fork', 'fork'], ['spade', 'spade'], ['shovel', 'spade'], ['rake', 'rake'],
  ['wheelbarrow', 'wheelbarrow'], ['shear', 'shears'], ['pruner', 'shears'],
  ['watering', 'watering-can'], ['hose', 'hose'], ['trowel', 'trowel'],
  ['glove', 'gloves'], ['shed', 'shed'], ['basket', 'basket']
];

function pictureName(tool) {
  const name = tool.name.toLowerCase();
  const match = TOOL_PICTURES.find(([word]) => name.includes(word));
  return match ? match[1] : 'default';
}

function makeToolPicture(tool, extraClass = '') {
  const img = document.createElement('img');
  img.className = `tool-pic ${extraClass}`.trim();
  img.alt = '';
  img.loading = 'lazy';
  setToolPicture(img, tool);
  return img;
}

function setToolPicture(img, tool) {
  const name = pictureName(tool);
  img.onerror = () => {
    img.onerror = null;
    img.src = `../img/tools/${name}.svg`;
  };
  img.src = `../img/tools/${name}.jpg`;
}

function makeToolCard(tool) {
  const card = document.createElement('article');
  card.className = `tile tool-card tool-card--${tool.status}`;

  const picture = document.createElement('div');
  picture.className = 'tool-card__pic';
  picture.append(makeToolPicture(tool));

  const title = document.createElement('h3');
  title.className = 'tile__title';
  title.textContent = tool.name;
  const category = document.createElement('p');
  category.className = 'row__meta';
  category.textContent = tool.category;

  const badges = document.createElement('div');
  badges.className = 'tool-card__badges';
  const condition = document.createElement('span');
  condition.className = 'badge badge--neutral';
  condition.textContent = `Condition: ${statusText(tool.condition)}`;
  badges.append(condition, makeBadge(tool.status));

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn--primary btn--sm';
  button.disabled = tool.status !== 'available';
  button.textContent = tool.status === 'available' ? 'Borrow' : 'Unavailable';
  button.setAttribute('aria-label', `Borrow ${tool.name}`);
  button.addEventListener('click', () => borrowTool(tool));

  // "Book for later" opens the booking window with this tool chosen
  const bookButton = document.createElement('button');
  bookButton.type = 'button';
  bookButton.className = 'btn btn--outline btn--sm';
  bookButton.textContent = 'Book for later';
  bookButton.disabled = tool.condition === 'damaged';
  bookButton.setAttribute('aria-label', `Book ${tool.name} for later`);
  bookButton.addEventListener('click', () => openBooking(tool));

  const actions = document.createElement('div');
  actions.className = 'tool-card__actions';
  actions.append(button, bookButton);

  card.append(picture, title, category, badges, actions);
  return card;
}

function showTools() {
  const search = toolSearch.value.trim().toLowerCase();

  const shown = allTools.filter((tool) => {
    const textMatches = tool.name.toLowerCase().includes(search);
    const categoryMatches = categorySelect.value === '' || tool.category === categorySelect.value;
    const statusMatches = statusFilter === 'all' || tool.status === statusFilter;
    return textMatches && categoryMatches && statusMatches;
  });

  toolsGrid.replaceChildren();
  if (shown.length === 0) {
    toolsGrid.append(emptyMessage('No tools found', 'Try another search or category.'));
  }
  shown.forEach((tool) => toolsGrid.append(makeToolCard(tool)));

  const free = allTools.filter((t) => t.status === 'available').length;
  document.querySelector('#tools-count').textContent = `Showing ${shown.length} of ${allTools.length} tools · ${free} available now`;

  // Numbers on the status tabs
  document.querySelector('[data-count="all"]').textContent = allTools.length;
  ['available', 'on_loan', 'damaged'].forEach((status) => {
    document.querySelector(`[data-count="${status}"]`).textContent = allTools.filter((t) => t.status === status).length;
  });
}

statusTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    statusFilter = tab.dataset.filter;
    statusTabs.forEach((other) => {
      const active = other === tab;
      other.classList.toggle('is-active', active);
      other.setAttribute('aria-pressed', String(active));
    });
    showTools();
  });
});

// Put each category once in the drop-down
function fillCategories() {
  const categories = [];
  allTools.forEach((tool) => {
    if (!categories.includes(tool.category)) categories.push(tool.category);
  });
  categories.sort().forEach((name) => {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    categorySelect.append(option);
  });
}

async function borrowTool(tool) {
  try {
    const loan = await sendJson(`/tools/${tool.id}/checkout`, 'POST', { days: 7 });
    showMessage(`${tool.name} borrowed. Please return it by ${shortDate.format(parseDay(loan.dueDate))}.`);
    allTools = await apiRequest('/tools');
    showTools();
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function loadTools() {
  try {
    allTools = await apiRequest('/tools');
    fillCategories();
    fillBookingTools();
    showTools();
  } catch (error) {
    toolsGrid.replaceChildren(emptyMessage('Could not load tools', error.message));
  }
}

// ---------------- Booking (a window that opens over the page) ----------------
const bookDialog = document.querySelector('#book-dialog');
const bookPic = document.querySelector('#book-pic');
const bookForm = document.querySelector('#book-form');
const bookTool = document.querySelector('#book-tool');
const bookStart = document.querySelector('#book-start');
const bookEnd = document.querySelector('#book-end');
const bookError = document.querySelector('#book-form-error');
const bookTaken = document.querySelector('#book-taken');

function fillBookingTools() {
  bookTool.replaceChildren();
  allTools.filter((tool) => tool.condition !== 'damaged').forEach((tool) => {
    const option = document.createElement('option');
    option.value = tool.id;
    option.textContent = tool.name;
    bookTool.append(option);
  });
  bookStart.min = todayText();
  bookEnd.min = todayText();
  showTakenDates();
}

// Show which days the chosen tool is already booked
async function showTakenDates() {
  if (!bookTool.value) return;
  try {
    const taken = await apiRequest(`/tools/${bookTool.value}/reservations`);
    if (taken.length === 0) {
      bookTaken.textContent = 'No bookings yet. Any dates are free.';
    } else {
      const ranges = taken.map((r) => `${shortDate.format(parseDay(r.startDate))} – ${shortDate.format(parseDay(r.endDate))}`);
      bookTaken.textContent = `Already booked: ${ranges.join(', ')}`;
    }
  } catch (error) {
    bookTaken.textContent = '';
  }
}

function showChosenTool() {
  const tool = allTools.find((t) => String(t.id) === bookTool.value);
  if (tool) setToolPicture(bookPic, tool);
  showTakenDates();
}

// Open the window. With a tool: that tool is chosen. Without: the first one.
function openBooking(tool) {
  if (bookTool.options.length === 0) {
    showMessage('No tools can be booked right now.', true);
    return;
  }
  bookForm.reset();
  bookError.textContent = '';
  if (tool) bookTool.value = String(tool.id);
  bookStart.min = todayText();
  bookEnd.min = todayText();
  showChosenTool();
  bookDialog.showModal();
  bookStart.focus();
}

function closeBooking() {
  bookDialog.close();
}

bookTool.addEventListener('change', showChosenTool);
document.querySelector('#open-booking').addEventListener('click', () => openBooking());
document.querySelector('#book-close').addEventListener('click', closeBooking);
document.querySelector('#book-cancel').addEventListener('click', closeBooking);
// Click on the dark area outside the window closes it
bookDialog.addEventListener('click', (event) => {
  if (event.target === bookDialog) closeBooking();
});

bookForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const startDate = bookStart.value;
  const endDate = bookEnd.value;

  if (!startDate || !endDate) {
    bookError.textContent = 'Please choose both dates.';
    return;
  }
  if (endDate < startDate) {
    bookError.textContent = 'The end date must be on or after the start date.';
    return;
  }

  try {
    bookError.textContent = '';
    const booking = await sendJson(`/tools/${bookTool.value}/reservations`, 'POST', { startDate, endDate });
    showMessage(`${booking.toolName} booked. Find it under My loans.`);
        funShow('cow', `${booking.toolName} booked`);
    closeBooking();
  } catch (error) {
    bookError.textContent = error.message;
  }
});

toolSearch.addEventListener('input', showTools);
categorySelect.addEventListener('change', showTools);

if (pageAllowed) {
  loadTools();
}
