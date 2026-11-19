// Browse, borrow and book tools (owner: Mayan)
// GET  /api/tools
// POST /api/tools/:id/checkout       { days }
// GET  /api/tools/:id/reservations   booked dates of one tool
// POST /api/tools/:id/reservations   { startDate, endDate }

const toolsGrid = document.querySelector('#tools-grid');
const toolSearch = document.querySelector('#tool-search');
const categorySelect = document.querySelector('#tool-category');
const onlyAvailable = document.querySelector('#only-available');

let allTools = [];

function makeToolCard(tool) {
  const card = document.createElement('article');
  card.className = `tile tool-tile tool-tile--${tool.status}`;

  const head = document.createElement('div');
  head.className = 'tile__head';
  const icon = document.createElement('span');
  icon.className = 'row__icon';
  icon.append(createIcon('tool'));
  const titles = document.createElement('div');
  const title = document.createElement('h3');
  title.className = 'tile__title';
  title.textContent = tool.name;
  const category = document.createElement('p');
  category.className = 'row__meta';
  category.textContent = tool.category;
  titles.append(title, category);
  head.append(icon, titles);

  const condition = document.createElement('p');
  condition.className = 'tile__meta';
  condition.textContent = `Condition: ${statusText(tool.condition)}`;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn--primary btn--sm';
  button.disabled = tool.status !== 'available';
  button.textContent = tool.status === 'available' ? 'Borrow' : 'Unavailable';
  button.setAttribute('aria-label', `Borrow ${tool.name}`);
  button.addEventListener('click', () => borrowTool(tool));

  // "Book" fills in the booking form below
  const bookButton = document.createElement('button');
  bookButton.type = 'button';
  bookButton.className = 'btn btn--ghost btn--sm';
  bookButton.textContent = 'Book';
  bookButton.disabled = tool.condition === 'damaged';
  bookButton.setAttribute('aria-label', `Book ${tool.name} for later`);
  bookButton.addEventListener('click', () => chooseToolToBook(tool));

  const actions = document.createElement('div');
  actions.className = 'tile__actions';
  actions.append(bookButton, button);

  const foot = document.createElement('div');
  foot.className = 'tile__foot';
  foot.append(makeBadge(tool.status), actions);

  card.append(head, condition, foot);
  return card;
}

function showTools() {
  const search = toolSearch.value.trim().toLowerCase();

  const shown = allTools.filter((tool) => {
    const textMatches = tool.name.toLowerCase().includes(search);
    const categoryMatches = categorySelect.value === '' || tool.category === categorySelect.value;
    const availableMatches = !onlyAvailable.checked || tool.status === 'available';
    return textMatches && categoryMatches && availableMatches;
  });

  toolsGrid.replaceChildren();
  if (shown.length === 0) {
    toolsGrid.append(emptyMessage('No tools found', 'Try another search or category.'));
  }
  shown.forEach((tool) => toolsGrid.append(makeToolCard(tool)));

  const free = allTools.filter((t) => t.status === 'available').length;
  document.querySelector('#tools-count').textContent = `Showing ${shown.length} of ${allTools.length} tools · ${free} available now`;
}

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

// ---------------- Booking ----------------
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

function chooseToolToBook(tool) {
  bookTool.value = String(tool.id);
  showTakenDates();
  bookStart.focus();
}

bookTool.addEventListener('change', showTakenDates);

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
    bookForm.reset();
    bookTool.value = String(booking.toolId);
    showTakenDates();
  } catch (error) {
    bookError.textContent = error.message;
  }
});

toolSearch.addEventListener('input', showTools);
categorySelect.addEventListener('change', showTools);
onlyAvailable.addEventListener('change', showTools);

if (pageAllowed) {
  loadTools();
}
