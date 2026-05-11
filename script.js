const boardEl = document.querySelector("#board");
const boardWrap = document.querySelector("#boardWrap");
const scene = document.querySelector("#scene");
const numberPad = document.querySelector("#numberPad");
const statusEl = document.querySelector("#status");
const levelButtons = [...document.querySelectorAll(".level")];
const timerEl = document.querySelector("#timer");
const mistakesEl = document.querySelector("#mistakes");
const hintsEl = document.querySelector("#hints");
const scoreEl = document.querySelector("#score");
const modal = document.querySelector("#gameModal");
const modalTitle = document.querySelector("#modalTitle");
const modalText = document.querySelector("#modalText");

const difficulty = {
  basic: { blanks: 34, label: "Basic", maxMistakes: 5, hints: 4, bonus: 1 },
  intermediate: { blanks: 46, label: "Intermediate", maxMistakes: 4, hints: 3, bonus: 2 },
  advanced: { blanks: 56, label: "Advanced", maxMistakes: 3, hints: 2, bonus: 3 }
};

let currentLevel = "basic";
let puzzle = [];
let startingPuzzle = [];
let solution = [];
let cells = [];
let selectedIndex = null;
let rotationX = 58;
let rotationZ = -36;
let dragStart = null;
let dragged = false;
let suppressClick = false;
let seconds = 0;
let timerId = null;
let mistakes = 0;
let hintsLeft = 0;
let score = 0;
let gameOver = false;
let scoredIndexes = new Set();
let lockedHintIndexes = new Set();

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pattern(row, col) {
  return (row * 3 + Math.floor(row / 3) + col) % 9;
}

function generateSolvedGrid() {
  const rows = shuffle([0, 1, 2]).flatMap(group => shuffle([0, 1, 2]).map(row => group * 3 + row));
  const cols = shuffle([0, 1, 2]).flatMap(group => shuffle([0, 1, 2]).map(col => group * 3 + col));
  const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);

  return rows.map(row => cols.map(col => nums[pattern(row, col)]));
}

function makePuzzle(grid, blanks) {
  const next = grid.map(row => [...row]);
  const positions = shuffle([...Array(81).keys()]);

  for (let i = 0; i < blanks; i++) {
    const index = positions[i];
    next[Math.floor(index / 9)][index % 9] = 0;
  }

  return next;
}

function newGame() {
  stopTimer();
  solution = generateSolvedGrid();
  puzzle = makePuzzle(solution, difficulty[currentLevel].blanks);
  startingPuzzle = puzzle.map(row => [...row]);
  selectedIndex = null;
  seconds = 0;
  mistakes = 0;
  hintsLeft = difficulty[currentLevel].hints;
  score = 0;
  gameOver = false;
  scoredIndexes = new Set();
  lockedHintIndexes = new Set();
  modal.classList.add("hidden");
  renderBoard();
  updateHud();
  startTimer();
  setStatus(`${difficulty[currentLevel].label} puzzle started. Fill every empty cell before mistakes run out.`);
}

function renderBoard() {
  boardEl.innerHTML = "";
  cells = [];

  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const value = puzzle[row][col];
      const index = row * 9 + col;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cell";
      button.dataset.row = row;
      button.dataset.col = col;
      button.dataset.index = index;
      button.textContent = value || "";
      button.setAttribute("aria-label", cellLabel(row, col, value));

      if (startingPuzzle[row][col]) {
        button.classList.add("given", "fixed-pop");
      }

      if (lockedHintIndexes.has(index)) {
        button.classList.add("hint", "fixed-pop");
      }

      button.addEventListener("click", () => {
        if (suppressClick) return;
        selectCell(index);
      });
      boardEl.appendChild(button);
      cells.push(button);
    }
  }
}

function cellLabel(row, col, value) {
  return `Row ${row + 1}, column ${col + 1}${value ? `, ${value}` : ", empty"}`;
}

function selectCell(index) {
  if (gameOver) return;
  selectedIndex = index;
  const row = Math.floor(index / 9);
  const col = index % 9;
  const boxRow = Math.floor(row / 3);
  const boxCol = Math.floor(col / 3);
  const selectedValue = puzzle[row][col];

  cells.forEach((cell, i) => {
    const cellRow = Math.floor(i / 9);
    const cellCol = i % 9;
    const sameBox = Math.floor(cellRow / 3) === boxRow && Math.floor(cellCol / 3) === boxCol;
    const sameNumber = selectedValue && puzzle[cellRow][cellCol] === selectedValue;
    cell.classList.toggle("selected", i === index);
    cell.classList.toggle("related", i !== index && (cellRow === row || cellCol === col || sameBox));
    cell.classList.toggle("same-number", i !== index && sameNumber);
  });
}

function enterNumber(value) {
  if (selectedIndex === null || gameOver) return;
  const row = Math.floor(selectedIndex / 9);
  const col = selectedIndex % 9;

  if (startingPuzzle[row][col] || lockedHintIndexes.has(selectedIndex)) {
    setStatus("That cell is part of the puzzle.");
    return;
  }

  const previous = puzzle[row][col];
  if (previous === value) return;

  puzzle[row][col] = value;
  cells[selectedIndex].textContent = value || "";
  cells[selectedIndex].setAttribute("aria-label", cellLabel(row, col, value));
  cells[selectedIndex].classList.remove("hint");

  if (value === 0) {
    cells[selectedIndex].classList.remove("bad");
    setStatus("Cell cleared.");
    selectCell(selectedIndex);
    return;
  }

  if (value === solution[row][col]) {
    if (!scoredIndexes.has(selectedIndex)) {
      score += 10 * difficulty[currentLevel].bonus;
      scoredIndexes.add(selectedIndex);
    }
    cells[selectedIndex].classList.remove("bad");
    setStatus("Correct.");
  } else {
    mistakes += 1;
    score = Math.max(0, score - 6);
    cells[selectedIndex].classList.add("bad");
    setStatus(`Wrong number. ${difficulty[currentLevel].maxMistakes - mistakes} mistakes left.`);
  }

  updateHud();
  selectCell(selectedIndex);

  if (mistakes >= difficulty[currentLevel].maxMistakes) {
    endGame(false);
  } else if (isComplete()) {
    endGame(true);
  }
}

function useHint() {
  if (gameOver) return;
  if (hintsLeft <= 0) {
    setStatus("No hints left.");
    return;
  }

  const emptyIndexes = [];
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      if (puzzle[row][col] !== solution[row][col]) {
        emptyIndexes.push(row * 9 + col);
      }
    }
  }

  if (!emptyIndexes.length) {
    endGame(true);
    return;
  }

  const index = selectedIndex !== null && emptyIndexes.includes(selectedIndex)
    ? selectedIndex
    : emptyIndexes[Math.floor(Math.random() * emptyIndexes.length)];
  const row = Math.floor(index / 9);
  const col = index % 9;

  puzzle[row][col] = solution[row][col];
  cells[index].textContent = solution[row][col];
  cells[index].classList.remove("bad");
  cells[index].classList.add("hint");
  lockedHintIndexes.add(index);
  hintsLeft -= 1;
  score = Math.max(0, score - 12);
  updateHud();
  selectCell(index);
  setStatus("Hint placed.");

  if (isComplete()) endGame(true);
}

function isComplete() {
  return puzzle.every((row, rowIndex) => row.every((value, colIndex) => value === solution[rowIndex][colIndex]));
}

function checkPuzzle() {
  if (gameOver) return;
  let wrong = 0;
  let empty = 0;

  cells.forEach((cell, index) => {
    const row = Math.floor(index / 9);
    const col = index % 9;
    const value = puzzle[row][col];
    const bad = value !== 0 && value !== solution[row][col];
    if (!value) empty++;
    if (bad) wrong++;
    cell.classList.toggle("bad", bad);
  });

  if (wrong) {
    setStatus(`${wrong} incorrect ${wrong === 1 ? "cell" : "cells"} highlighted.`);
  } else if (empty) {
    setStatus(`No wrong numbers. ${empty} empty ${empty === 1 ? "cell" : "cells"} left.`);
  } else {
    endGame(true);
  }
}

function revealSolution() {
  if (gameOver) return;
  puzzle = solution.map(row => [...row]);
  renderBoard();
  endGame(false, "Solution revealed.");
}

function endGame(won, customMessage = "") {
  gameOver = true;
  stopTimer();
  const timeBonus = won ? Math.max(0, 300 - seconds) * difficulty[currentLevel].bonus : 0;
  if (won) score += timeBonus + hintsLeft * 25;
  updateHud();
  cells.forEach(cell => cell.disabled = true);

  modalTitle.textContent = won ? "Puzzle Complete" : "Game Over";
  modalText.textContent = won
    ? `Score ${score} | Time ${formatTime(seconds)} | Mistakes ${mistakes}`
    : `${customMessage || "Mistake limit reached."} Score ${score} | Time ${formatTime(seconds)}`;
  modal.classList.remove("hidden");
  setStatus(won ? "You solved the puzzle." : customMessage || "Game over.");
}

function startTimer() {
  timerId = window.setInterval(() => {
    seconds += 1;
    updateHud();
  }, 1000);
}

function stopTimer() {
  if (timerId) {
    window.clearInterval(timerId);
    timerId = null;
  }
}

function formatTime(totalSeconds) {
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const secs = String(totalSeconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

function updateHud() {
  timerEl.textContent = formatTime(seconds);
  mistakesEl.textContent = `${mistakes}/${difficulty[currentLevel].maxMistakes}`;
  hintsEl.textContent = hintsLeft;
  scoreEl.textContent = score;
}

function setStatus(message) {
  statusEl.textContent = message;
}

function buildNumberPad() {
  for (let value = 1; value <= 9; value++) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = value;
    button.addEventListener("click", () => enterNumber(value));
    numberPad.appendChild(button);
  }

  const erase = document.createElement("button");
  erase.type = "button";
  erase.className = "erase";
  erase.textContent = "Clear";
  erase.addEventListener("click", () => enterNumber(0));
  numberPad.appendChild(erase);
}

function updateRotation() {
  boardWrap.style.setProperty("--rx", `${rotationX}deg`);
  boardWrap.style.setProperty("--rz", `${rotationZ}deg`);
}

function beginDrag(event) {
  if (gameOver) return;
  dragStart = {
    x: event.clientX,
    y: event.clientY,
    rx: rotationX,
    rz: rotationZ
  };
  dragged = false;
  boardWrap.classList.add("dragging");
  scene.setPointerCapture(event.pointerId);
}

function moveDrag(event) {
  if (!dragStart) return;
  const dx = event.clientX - dragStart.x;
  const dy = event.clientY - dragStart.y;
  dragged = dragged || Math.abs(dx) + Math.abs(dy) > 8;
  rotationX = Math.max(18, Math.min(78, dragStart.rx - dy * 0.3));
  rotationZ = dragStart.rz + dx * 0.3;
  updateRotation();
}

function endDrag(event) {
  if (dragged) {
    suppressClick = true;
    window.setTimeout(() => {
      suppressClick = false;
    }, 80);
  }
  dragStart = null;
  boardWrap.classList.remove("dragging");
  if (scene.hasPointerCapture(event.pointerId)) {
    scene.releasePointerCapture(event.pointerId);
  }
}

levelButtons.forEach(button => {
  button.addEventListener("click", () => {
    currentLevel = button.dataset.level;
    levelButtons.forEach(item => item.classList.toggle("active", item === button));
    newGame();
  });
});

document.querySelector("#newGame").addEventListener("click", newGame);
document.querySelector("#hintPuzzle").addEventListener("click", useHint);
document.querySelector("#checkPuzzle").addEventListener("click", checkPuzzle);
document.querySelector("#solvePuzzle").addEventListener("click", revealSolution);
document.querySelector("#modalNewGame").addEventListener("click", newGame);
document.querySelector("#resetView").addEventListener("click", () => {
  rotationX = 58;
  rotationZ = -36;
  updateRotation();
});

document.addEventListener("keydown", event => {
  if (/^[1-9]$/.test(event.key)) enterNumber(Number(event.key));
  if (event.key === "Backspace" || event.key === "Delete" || event.key === "0") enterNumber(0);
});

scene.addEventListener("pointerdown", beginDrag);
scene.addEventListener("pointermove", moveDrag);
scene.addEventListener("pointerup", endDrag);
scene.addEventListener("pointercancel", endDrag);

buildNumberPad();
newGame();
