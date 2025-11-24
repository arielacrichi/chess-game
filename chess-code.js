
// Unicode pieces
const PIECES = {
    wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
    bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟'
};

// Game state
let board = [];
let whiteToMove = true;
let selected = null; // {r,c}
let legalMoves = [];
let flipped = false;
let castling = { wK: true, wQ: true, bK: true, bQ: true }; // rights
let enPassant = null; // {r,c} target square that can be captured into
let history = []; // stack of move objects for undo

const boardEl = document.getElementById('board');
const turnLabel = document.getElementById('turnLabel');
const selLabel = document.getElementById('selLabel');
const movesEl = document.getElementById('moves');
const statusLabel = document.getElementById('statusLabel');

function resetBoard() {
    board = [
        ['bR', 'bN', 'bB', 'bQ', 'bK', 'bB', 'bN', 'bR'],
        ['bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP'],
        ['', '', '', '', '', '', '', ''],
        ['', '', '', '', '', '', '', ''],
        ['', '', '', '', '', '', '', ''],
        ['', '', '', '', '', '', '', ''],
        ['wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP'],
        ['wR', 'wN', 'wB', 'wQ', 'wK', 'wB', 'wN', 'wR']
    ];
    whiteToMove = true; selected = null; legalMoves = []; flipped = false; history = []; movesEl.innerHTML = '';
    castling = { wK: true, wQ: true, bK: true, bQ: true }; enPassant = null; updateUI();
}

function renderBoard() {
    boardEl.innerHTML = '';
    const dims = [...Array(8).keys()];
    const rows = flipped ? dims.slice().reverse() : dims;
    for (let rIdx = 0; rIdx < 8; rIdx++) {
        const r = rows[rIdx];
        const cols = flipped ? dims.slice().reverse() : dims;
        for (let cIdx = 0; cIdx < 8; cIdx++) {
            const c = cols[cIdx];
            const sq = document.createElement('div');
            sq.className = 'square ' + (((r + c) % 2 === 0) ? 'light' : 'dark');
            sq.dataset.r = r; sq.dataset.c = c;
            const piece = board[r][c];
            if (piece) sq.textContent = PIECES[piece];
            // highlights
            if (selected && selected.r == r && selected.c == c) sq.classList.add('selected');
            const moveHere = legalMoves.find(m => m.to.r == r && m.to.c == c);
            if (moveHere) {
                if (moveHere.capture) sq.classList.add('capture'); else sq.classList.add('move');
            }
            sq.addEventListener('click', onSquareClick);
            boardEl.appendChild(sq);
        }
    }
}

function onSquareClick(e) {
    const r = parseInt(e.currentTarget.dataset.r, 10);
    const c = parseInt(e.currentTarget.dataset.c, 10);
    const piece = board[r][c];
    if (selected) {
        // try to move
        const move = legalMoves.find(m => m.to.r == r && m.to.c == c);
        if (move) { doMove(move); return; }
    }
    // select a piece if it's the player's
    if (piece && ((piece[0] == 'w') === whiteToMove)) {
        selected = { r, c };
        legalMoves = generateLegalMovesFor(r, c);
        selLabel.textContent = coordsToAl(selected.r, selected.c) + ' ' + board[selected.r][selected.c];
    } else {
        // clicked empty or opponent piece: deselect
        selected = null; legalMoves = []; selLabel.textContent = '—';
    }
    renderBoard();
}

function doMove(move) {
    // save state for undo
    const state = {
        from: move.from, to: move.to, piece: board[move.from.r][move.from.c],
        captured: board[move.to.r][move.to.c], castle: move.castle || null,
        enPassantCapture: move.enPassantCapture || null, prevEnPassant: enPassant ? { r: enPassant.r, c: enPassant.c } : null,
        prevCastling: { ...castling }
    };

    // move piece
    board[move.to.r][move.to.c] = board[move.from.r][move.from.c];
    board[move.from.r][move.from.c] = '';

    // handle en passant capture
    if (move.enPassantCapture) { const cap = move.enPassantCapture; state.captured = board[cap.r][cap.c]; board[cap.r][cap.c] = ''; }

    // handle castling (move rook)
    if (move.castle) {
        if (move.castle == 'K') {
            // king side: rook from h to f
            const r = move.to.r; board[r][5] = board[r][7]; board[r][7] = '';
        } else if (move.castle == 'Q') {
            const r = move.to.r; board[r][3] = board[r][0]; board[r][0] = '';
        }
    }

    // pawn promotion
    const moved = board[move.to.r][move.to.c];
    if (moved == 'wP' && move.to.r == 0) board[move.to.r][move.to.c] = 'wQ';
    if (moved == 'bP' && move.to.r == 7) board[move.to.r][move.to.c] = 'bQ';

    // update castling rights
    updateCastlingRights(state.from, state.to, state.piece);

    // update enPassant target: set only if pawn moved two squares
    if (state.piece[1] == 'P' && Math.abs(state.from.r - state.to.r) == 2) {
        enPassant = { r: (state.from.r + state.to.r) / 2, c: state.from.c };
    } else { enPassant = null; }

    history.push(state);

    // record move
    const notation = moveToNotation(state, move);
    const pElem = document.createElement('div'); pElem.textContent = notation; movesEl.appendChild(pElem); movesEl.scrollTop = movesEl.scrollHeight;

    // switch player
    whiteToMove = !whiteToMove; selected = null; legalMoves = []; selLabel.textContent = '—'; updateUI();
}

function undo() {
    if (history.length == 0) return;
    const state = history.pop();
    // restore
    board[state.from.r][state.from.c] = state.piece;
    board[state.to.r][state.to.c] = state.captured && !state.enPassantCapture ? state.captured : '';
    if (state.enPassantCapture) board[state.enPassantCapture.r][state.enPassantCapture.c] = state.captured;
    if (state.castle) {
        // move rook back
        if (state.castle == 'K') { const r = state.to.r; board[r][7] = board[r][5]; board[r][5] = ''; }
        if (state.castle == 'Q') { const r = state.to.r; board[r][0] = board[r][3]; board[r][3] = ''; }
    }
    enPassant = state.prevEnPassant ? { r: state.prevEnPassant.r, c: state.prevEnPassant.c } : null;
    castling = { ...state.prevCastling };
    // remove last move UI
    if (movesEl.lastChild) movesEl.removeChild(movesEl.lastChild);
    whiteToMove = !whiteToMove; selected = null; legalMoves = []; selLabel.textContent = '—'; updateUI();
}

function updateCastlingRights(from, to, piece) {
    if (piece == 'wK') { castling.wK = false; castling.wQ = false; }
    if (piece == 'bK') { castling.bK = false; castling.bQ = false; }
    // rooks
    if (piece == 'wR') {
        if (from.r == 7 && from.c == 0) castling.wQ = false;
        if (from.r == 7 && from.c == 7) castling.wK = false;
    }
    if (piece == 'bR') {
        if (from.r == 0 && from.c == 0) castling.bQ = false;
        if (from.r == 0 && from.c == 7) castling.bK = false;
    }
    // also if rook was captured
    // if a rook is captured at starting squares, clear rights
    if (to.r == 7 && to.c == 0 && board[to.r][to.c] == '') castling.wQ = false;
    if (to.r == 7 && to.c == 7 && board[to.r][to.c] == '') castling.wK = false;
    if (to.r == 0 && to.c == 0 && board[to.r][to.c] == '') castling.bQ = false;
    if (to.r == 0 && to.c == 7 && board[to.r][to.c] == '') castling.bK = false;
}

function moveToNotation(state, move) {
    const piece = state.piece; const cap = state.captured ? 'x' : '';
    if (move.castle) return move.castle == 'K' ? (piece[0] == 'w' ? 'O-O' : 'O-O') : 'O-O-O';
    const fromAl = coordsToAl(state.from.r, state.from.c); const toAl = coordsToAl(state.to.r, state.to.c);
    return `${fromAl}${cap}${toAl} ${piece}`;
}

function updateUI() {
    turnLabel.textContent = whiteToMove ? 'White' : 'Black';
    // check status
    if (isKingInCheck(whiteToMove)) {
        statusLabel.textContent = 'Check';
    } else { statusLabel.textContent = '—'; }
    // check for checkmate/stalemate
    const anyMoves = playerHasAnyLegalMoves(whiteToMove);
    if (!anyMoves) {
        if (isKingInCheck(whiteToMove)) statusLabel.textContent = (whiteToMove ? 'White checkmated' : 'Black checkmated');
        else statusLabel.textContent = 'Stalemate';
    }
    renderBoard();
}

// Helpers
function inBounds(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8 }
function isEmpty(r, c) { return inBounds(r, c) && board[r][c] == '' }
function isEnemy(r, c, white) { return inBounds(r, c) && board[r][c] && ((board[r][c][0] == 'w') !== white) }
function coordsToAl(r, c) { // algebraic like e2
    const file = 'abcdefgh'[c]; const rank = 8 - r; return file + rank;
}

// Generate pseudo-legal moves (includes castling and en passant) but does NOT check for leaving king in check
function generatePseudoMovesFor(r, c) {
    const piece = board[r][c]; if (!piece) return [];
    const white = piece[0] == 'w'; const type = piece[1];
    let moves = [];
    const add = (toR, toC, opts = {}) => { if (inBounds(toR, toC)) moves.push({ from: { r, c }, to: { r: toR, c: toC }, capture: !!board[toR][toC], ...opts }); };

    if (type == 'P') {
        const dir = white ? -1 : 1;
        // forward one
        if (inBounds(r + dir, c) && board[r + dir][c] == '') add(r + dir, c);
        // forward two
        const startRow = white ? 6 : 1; if (r == startRow && board[r + dir][c] == '' && board[r + 2 * dir][c] == '') add(r + 2 * dir, c);
        // captures and en passant
        for (const dc of [-1, 1]) {
            const nr = r + dir, nc = c + dc;
            if (isEnemy(nr, nc, white)) add(nr, nc, { capture: true });
            // en passant capture
            if (enPassant && enPassant.r == nr && enPassant.c == nc) { add(nr, nc, { enPassantCapture: { r: r, c: nc }, capture: true }); }
        }
    }

    if (type == 'N') {
        const deltas = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
        for (const [dr, dc] of deltas) { const nr = r + dr, nc = c + dc; if (inBounds(nr, nc) && (!board[nr][nc] || isEnemy(nr, nc, white))) add(nr, nc, { capture: !!board[nr][nc] }); }
    }

    if (type == 'B' || type == 'R' || type == 'Q') {
        const dirs = [];
        if (type == 'B' || type == 'Q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        if (type == 'R' || type == 'Q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        for (const [dr, dc] of dirs) {
            let nr = r + dr, nc = c + dc; while (inBounds(nr, nc)) {
                if (board[nr][nc] == '') { add(nr, nc); nr += dr; nc += dc; continue; }
                if (isEnemy(nr, nc, white)) { add(nr, nc, { capture: true }); }
                break;
            }
        }
    }

    if (type == 'K') {
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if (dr == 0 && dc == 0) continue; const nr = r + dr, nc = c + dc; if (inBounds(nr, nc) && (!board[nr][nc] || isEnemy(nr, nc, white))) add(nr, nc, { capture: !!board[nr][nc] }); }
        // castling
        if (white) {
            if (castling.wK) { // king side: squares f1(7,5) and g1(7,6) must be empty and not attacked
                if (board[7][5] == '' && board[7][6] == '' && !squaresAttacked([{ r: 7, c: 4 }, { r: 7, c: 5 }, { r: 7, c: 6 }], false)) add(7, 6, { castle: 'K' });
            }
            if (castling.wQ) { // queen side: squares b1(7,1),c1(7,2),d1(7,3) empty and not attacked for king path
                if (board[7][1] == '' && board[7][2] == '' && board[7][3] == '' && !squaresAttacked([{ r: 7, c: 4 }, { r: 7, c: 3 }, { r: 7, c: 2 }], false)) add(7, 2, { castle: 'Q' });
            }
        } else {
            if (castling.bK) { if (board[0][5] == '' && board[0][6] == '' && !squaresAttacked([{ r: 0, c: 4 }, { r: 0, c: 5 }, { r: 0, c: 6 }], true)) add(0, 6, { castle: 'K' }); }
            if (castling.bQ) { if (board[0][1] == '' && board[0][2] == '' && board[0][3] == '' && !squaresAttacked([{ r: 0, c: 4 }, { r: 0, c: 3 }, { r: 0, c: 2 }], true)) add(0, 2, { castle: 'Q' }); }
        }
    }

    return moves;
}

// Generate legal moves by filtering out moves that leave king in check
function generateLegalMovesFor(r, c) {
    const pseudo = generatePseudoMovesFor(r, c);
    const legal = [];
    for (const m of pseudo) {
        const snapshot = makeSnapshot(m);
        applyMoveSnapshot(snapshot);
        const inCheck = isKingInCheck((board[m.to.r][m.to.c][0] == 'w') ? true : false); // this tries to compute incorrectly; instead we need to test side that just moved's king
        // Actually we want to test the side who just moved - so if white moved, test white king safety
        const moverWhite = snapshot.piece[0] == 'w';
        const kingInCheck = isKingInCheck(moverWhite);
        revertSnapshot(snapshot);
        if (!kingInCheck) legal.push(m);
    }
    return legal;
}

// Helper to test squares attacked by enemy (used for castling legality)
function squaresAttacked(squares, byWhite) {
    // byWhite true means white attacks squares
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const p = board[r][c]; if (!p) continue; if ((p[0] == 'w') !== byWhite) continue;
        const attacks = generateAttacksFrom(r, c);
        for (const a of attacks) { if (squares.find(s => s.r == a.r && s.c == a.c)) return true; }
    }
    return false;
}

// Generate attack squares for piece at r,c (ignores pins and leaving king in check) — for pawns, only capture squares
function generateAttacksFrom(r, c) {
    const piece = board[r][c]; if (!piece) return [];
    const white = piece[0] == 'w'; const type = piece[1];
    let attacks = [];
    const add = (nr, nc) => { if (inBounds(nr, nc)) attacks.push({ r: nr, c: nc }); };
    if (type == 'P') {
        const dir = white ? -1 : 1; for (const dc of [-1, 1]) add(r + dir, c + dc);
    } else if (type == 'N') {
        const deltas = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]; for (const [dr, dc] of deltas) add(r + dr, c + dc);
    } else if (type == 'B' || type == 'R' || type == 'Q') {
        const dirs = [];
        if (type == 'B' || type == 'Q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        if (type == 'R' || type == 'Q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        for (const [dr, dc] of dirs) { let nr = r + dr, nc = c + dc; while (inBounds(nr, nc)) { attacks.push({ r: nr, c: nc }); if (board[nr][nc]) break; nr += dr; nc += dc; } }
    } else if (type == 'K') {
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if (dr == 0 && dc == 0) continue; add(r + dr, c + dc); }
    }
    return attacks;
}

// Snapshot helpers to simulate moves and revert cleanly
function makeSnapshot(move) {
    return {
        from: { ...move.from }, to: { ...move.to }, piece: board[move.from.r][move.from.c], captured: board[move.to.r][move.to.c],
        enPassantCapture: move.enPassantCapture ? { r: move.enPassantCapture.r, c: move.enPassantCapture.c } : null, prevEnPassant: enPassant ? { r: enPassant.r, c: enPassant.c } : null, prevCastling: { ...castling }
    };
}
function applyMoveSnapshot(s) {
    board[s.to.r][s.to.c] = board[s.from.r][s.from.c]; board[s.from.r][s.from.c] = '';
    if (s.enPassantCapture) { board[s.enPassantCapture.r][s.enPassantCapture.c] = ''; }
    if (s.piece[1] == 'P' && Math.abs(s.from.r - s.to.r) == 2) { enPassant = { r: (s.from.r + s.to.r) / 2, c: s.from.c }; } else enPassant = null;
    // castling rook move for simulation
    const deltaC = s.to.c - s.from.c;
    if (s.piece[1] == 'K' && Math.abs(deltaC) == 2) { if (deltaC > 0) { board[s.to.r][5] = board[s.to.r][7]; board[s.to.r][7] = ''; } else { board[s.to.r][3] = board[s.to.r][0]; board[s.to.r][0] = ''; } }
}
function revertSnapshot(s) {
    // revert board
    board[s.from.r][s.from.c] = s.piece; board[s.to.r][s.to.c] = s.captured || '';
    if (s.enPassantCapture) board[s.enPassantCapture.r][s.enPassantCapture.c] = (s.piece[0] == 'w') ? 'bP' : 'wP';
    enPassant = s.prevEnPassant ? { r: s.prevEnPassant.r, c: s.prevEnPassant.c } : null;
    castling = { ...s.prevCastling };
    // revert rook if castling occurred
    const deltaC = s.to.c - s.from.c;
    if (s.piece[1] == 'K' && Math.abs(deltaC) == 2) { if (deltaC > 0) { board[s.to.r][7] = board[s.to.r][5]; board[s.to.r][5] = ''; } else { board[s.to.r][0] = board[s.to.r][3]; board[s.to.r][3] = ''; } }
}

// Determine if the given side's king is in check
function isKingInCheck(white) {
    // find king
    let kr = -1, kc = -1; for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { if (board[r][c] === (white ? 'wK' : 'bK')) { kr = r; kc = c; } }
    if (kr == -1) return false; // shouldn't happen
    // check every enemy piece if it attacks king square
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = board[r][c]; if (!p) continue; if ((p[0] == 'w') === white) continue; const attacks = generateAttacksFrom(r, c); if (attacks.find(a => a.r == kr && a.c == kc)) return true; }
    return false;
}

function playerHasAnyLegalMoves(white) {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = board[r][c]; if (!p) continue; if ((p[0] == 'w') !== white) continue; const legal = generateLegalMovesFor(r, c); if (legal.length > 0) return true; }
    return false;
}

// Init UI
document.getElementById('resetBtn').addEventListener('click', resetBoard);
document.getElementById('flipBtn').addEventListener('click', () => { flipped = !flipped; renderBoard(); });
document.getElementById('undoBtn').addEventListener('click', undo);

resetBoard();
