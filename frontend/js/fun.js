// Fun pop-ups (owner: Moaaz)
// funShow('chicken' | 'worm' | 'cow' | 'goose', text)
// After register or login the page changes, so auth.js saves the animal in
// sessionStorage and the next page shows it.

const FUN_PICTURES = {
  chicken: `
    <svg width="110" height="110" viewBox="0 0 110 110" aria-hidden="true">
      <ellipse cx="55" cy="65" rx="32" ry="26" fill="#fff" stroke="#333" stroke-width="2"/>
      <circle cx="80" cy="38" r="15" fill="#fff" stroke="#333" stroke-width="2"/>
      <path d="M76 22q4-10 10-2q4-8 8 2" fill="#e2483d"/>
      <path d="M94 38l12 4-12 4z" fill="#f2c94c"/>
      <circle cx="84" cy="35" r="2.5" fill="#222"/>
      <path d="M45 90v12M62 90v12" stroke="#f2994a" stroke-width="4"/>
    </svg>
    <svg class="fun__egg" width="46" height="56" viewBox="0 0 46 56" aria-hidden="true">
      <ellipse cx="23" cy="30" rx="18" ry="23" fill="#fbeedb" stroke="#c9a873" stroke-width="2"/>
    </svg>`,
  worm: `
    <svg width="70" height="110" viewBox="0 0 70 110" aria-hidden="true">
      <rect x="20" y="20" width="30" height="100" rx="15" fill="#e58aa0"/>
      <path d="M20 50h30M20 70h30M20 90h30" stroke="#c96a82" stroke-width="2"/>
      <circle cx="29" cy="34" r="3.5" fill="#222"/>
      <circle cx="41" cy="34" r="3.5" fill="#222"/>
      <path d="M28 44q7 6 14 0" stroke="#222" stroke-width="2" fill="none"/>
    </svg>`,
  cow: `
    <svg width="150" height="110" viewBox="0 0 150 110" aria-hidden="true">
      <ellipse cx="70" cy="55" rx="50" ry="30" fill="#fff" stroke="#222" stroke-width="2"/>
      <ellipse cx="55" cy="45" rx="12" ry="9" fill="#222"/>
      <ellipse cx="88" cy="62" rx="10" ry="7" fill="#222"/>
      <rect x="32" y="78" width="9" height="26" fill="#fff" stroke="#222" stroke-width="2"/>
      <rect x="95" y="78" width="9" height="26" fill="#fff" stroke="#222" stroke-width="2"/>
      <ellipse cx="128" cy="40" rx="18" ry="15" fill="#fff" stroke="#222" stroke-width="2"/>
      <ellipse cx="136" cy="47" rx="9" ry="7" fill="#f4b6c2"/>
      <circle cx="125" cy="35" r="2.5" fill="#222"/>
      <path d="M118 24l-6-8M134 24l5-8" stroke="#222" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="70" cy="84" rx="9" ry="6" fill="#f4b6c2"/>
      <circle class="fun__drop" cx="70" cy="92" r="3" fill="#fff" stroke="#bbb"/>
    </svg>`,
  bucket: `
    <svg width="70" height="50" viewBox="0 0 70 50" aria-hidden="true">
      <path d="M8 6h54l-7 42H15z" fill="#9aa5ad" stroke="#555" stroke-width="2"/>
      <rect class="fun__milk" x="12" y="44" width="46" height="0" fill="#fff"/>
    </svg>`,
  goose: `
    <svg class="fun__shake" width="120" height="120" viewBox="0 0 120 120" aria-hidden="true">
      <ellipse cx="50" cy="80" rx="38" ry="24" fill="#fff" stroke="#333" stroke-width="2"/>
      <path d="M75 70q10-40 15-50" stroke="#fff" stroke-width="14" stroke-linecap="round"/>
      <path d="M75 70q10-40 15-50" stroke="#333" stroke-width="2" fill="none"/>
      <circle cx="92" cy="20" r="12" fill="#fff" stroke="#333" stroke-width="2"/>
      <path d="M102 18l16 4-16 6z" fill="#f2994a"/>
      <path d="M86 13l10 4" stroke="#222" stroke-width="3"/>
      <circle cx="92" cy="20" r="2.5" fill="#222"/>
      <path d="M40 104v10M58 104v10" stroke="#f2994a" stroke-width="4"/>
    </svg>`
};

// One animal at a time: the next one waits until the current one leaves
const funQueue = [];
let funBusy = false;

function funShow(kind, text) {
  funQueue.push({ kind, text });
  if (!funBusy) funNext();
}

function funNext() {
  const item = funQueue.shift();
  if (!item) {
    funBusy = false;
    return;
  }
  funBusy = true;

  const box = document.createElement('div');
  box.className = `fun fun--${item.kind}`;
  box.setAttribute('role', 'status');

  // The text is set with textContent, never as HTML (names come from the user)
  const bubble = document.createElement('div');
  bubble.className = 'fun__bubble';
  bubble.textContent = item.text;

  if (item.kind === 'cow') {
    box.innerHTML = FUN_PICTURES.cow;
    const side = document.createElement('div');
    side.className = 'fun__side';
    side.innerHTML = FUN_PICTURES.bucket;
    side.prepend(bubble);
    box.append(side);
  } else {
    box.innerHTML = FUN_PICTURES[item.kind];
    box.append(bubble);
  }
  document.body.append(box);

  setTimeout(() => box.classList.add('is-in'), 50);

  // Fill the milk bucket a little at a time
  const milk = box.querySelector('.fun__milk');
  if (milk) {
    let height = 0;
    const timer = setInterval(() => {
      height += 2;
      milk.setAttribute('y', 44 - height);
      milk.setAttribute('height', height);
      if (height >= 30) clearInterval(timer);
    }, 80);
  }

  setTimeout(() => box.classList.remove('is-in'), 4000);
  setTimeout(() => {
    box.remove();
    funNext();
  }, 5000);
}

// Show the animal that auth.js saved before the page changed
function funFromLastPage() {
  const saved = sessionStorage.getItem('fun-next');
  if (!saved) return;
  sessionStorage.removeItem('fun-next');
  const user = typeof getUser === 'function' ? getUser() : null;
  const firstName = user && user.name ? user.name.split(' ')[0] : 'gardener';
  if (saved === 'chicken') funShow('chicken', `Welcome to the garden, ${firstName}!`);
  if (saved === 'worm') funShow('worm', `Welcome back, ${firstName}!`);
}

// A loan is "time to return" when it is overdue or due today
function funCheckLoans(loans) {
  const dueNow = loans.find((l) => l.status === 'on_loan' &&
    (l.overdue || daysFromToday(parseDay(l.dueDate)) <= 0));
  if (dueNow) funShow('goose', `HONK! Return the ${dueNow.toolName}!`);
}

funFromLastPage();
