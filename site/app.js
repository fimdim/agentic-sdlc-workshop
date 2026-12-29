import {
  COLUMNS,
  COLUMN_TITLES,
  addCard,
  cardsIn,
  countByColumn,
  describeVersion,
  loadBoard,
  moveCard,
  neighbourColumn,
  removeCard,
  renameCard,
  saveBoard,
} from './board.js';

const boardEl = document.querySelector('#board');
const form = document.querySelector('#add-form');
const titleInput = document.querySelector('#new-title');
const errorEl = document.querySelector('#form-error');
const summaryEl = document.querySelector('#summary');
const versionEl = document.querySelector('#version');

let board = loadBoard(window.localStorage);
let renamingId = null;

function update(next) {
  board = next;
  saveBoard(window.localStorage, board);
  render();
}

function showError(message) {
  errorEl.textContent = message;
  errorEl.hidden = !message;
}

function button(label, onClick, { ariaLabel, className } = {}) {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = label;
  if (ariaLabel) el.setAttribute('aria-label', ariaLabel);
  if (className) el.className = className;
  el.addEventListener('click', onClick);
  return el;
}

function renderCard(card) {
  const item = document.createElement('li');
  item.className = 'card';

  if (renamingId === card.id) {
    const input = document.createElement('input');
    input.className = 'rename-input';
    input.value = card.title;
    input.setAttribute('aria-label', `New title for ${card.title}`);
    const finish = (save) => {
      renamingId = null;
      if (save) update(renameCard(board, card.id, input.value));
      else render();
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') finish(true);
      if (event.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    item.append(input);
    queueMicrotask(() => input.focus());
    return item;
  }

  const title = document.createElement('p');
  title.className = 'card-title';
  title.textContent = card.title;

  const actions = document.createElement('div');
  actions.className = 'card-actions';
  const left = neighbourColumn(card.column, 'left');
  const right = neighbourColumn(card.column, 'right');
  if (left) actions.append(button('←', () => update(moveCard(board, card.id, left)), { ariaLabel: `Move "${card.title}" to ${COLUMN_TITLES[left]}` }));
  if (right) actions.append(button('→', () => update(moveCard(board, card.id, right)), { ariaLabel: `Move "${card.title}" to ${COLUMN_TITLES[right]}` }));
  actions.append(button('Rename', () => { renamingId = card.id; render(); }, { ariaLabel: `Rename "${card.title}"` }));
  actions.append(button('Delete', () => update(removeCard(board, card.id)), { ariaLabel: `Delete "${card.title}"`, className: 'danger' }));

  item.append(title, actions);
  return item;
}

function render() {
  const counts = countByColumn(board);
  boardEl.replaceChildren(
    ...COLUMNS.map((column) => {
      const section = document.createElement('section');
      section.className = 'column';
      section.dataset.column = column;
      const heading = document.createElement('h2');
      heading.append(`${COLUMN_TITLES[column]} `);
      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = `(${counts[column]})`;
      heading.append(count);
      const list = document.createElement('ul');
      list.className = 'cards';
      const cards = cardsIn(board, column);
      if (cards.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'empty';
        empty.textContent = 'Nothing here yet.';
        list.append(empty);
      } else {
        list.append(...cards.map(renderCard));
      }
      section.append(heading, list);
      return section;
    }),
  );
  const total = board.cards.length;
  summaryEl.textContent = `${total} ${total === 1 ? 'card' : 'cards'} · ${counts.shipped} shipped`;
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  try {
    update(addCard(board, titleInput.value));
    titleInput.value = '';
    showError('');
  } catch (error) {
    showError(error.message === 'title is required' ? 'Give the idea a title.' : error.message);
  }
  titleInput.focus();
});

async function showVersion() {
  try {
    const response = await fetch('version.json', { cache: 'no-store' });
    if (response.ok) versionEl.textContent = describeVersion(await response.json());
  } catch {
    versionEl.textContent = 'local build';
  }
}

render();
showVersion();
