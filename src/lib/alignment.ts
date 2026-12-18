/** The source between \\begin{align} and \\end{align}, without either wrapper. */
interface AlignmentScan {
  rows: string[];
  separators: string[];
  columnSeparators: number[];
  firstEquality: number;
  numberingCommands: Array<{ from: number; to: number }>;
  endsInComment: boolean;
}

/**
 * A small structural scanner, not a TeX evaluator. Unknown commands and unfinished
 * groups remain intact. Only breaks and numbering commands at the outer level
 * are interpreted; matrices, braced arguments and \\left/\\right groups are opaque.
 */
function scanAlignment(body: string): AlignmentScan {
  const rows: string[] = [];
  const separators: string[] = [];
  const columnSeparators: number[] = [];
  let firstEquality = -1;
  let parentheses = 0;
  let closingDelimiter = -1;
  const numberingCommands: AlignmentScan['numberingCommands'] = [];
  let rowStart = 0;
  let braces = 0;
  let fences = 0;
  let groups = 0;
  const environments: string[] = [];
  let comment = false;

  for (let at = 0; at < body.length;) {
    const character = body[at];
    if (comment) {
      if (character === '\n' || character === '\r') comment = false;
      at += 1;
      continue;
    }
    if (character === '%') { comment = true; at += 1; continue; }
    if (character === '{') { braces += 1; at += 1; continue; }
    if (character === '}') { braces = Math.max(0, braces - 1); at += 1; continue; }
    const topLevel = braces === 0 && fences === 0 && groups === 0 && environments.length === 0;
    if (character === '&' && topLevel) columnSeparators.push(at);
    // Plain parentheses and optional arguments can contain equalities such
    // as P(X=x) or \sqrt[n=2]{x}. They do not protect TeX's & or \\ tokens.
    if (topLevel && firstEquality < 0 && at !== closingDelimiter) {
      if (character === '(' || character === '[') parentheses++;
      else if (character === ')' || character === ']') parentheses = Math.max(0, parentheses - 1);
      else if (character === '=' && !parentheses && !/\\not\s*$/.test(body.slice(0, at))) firstEquality = at;
    }
    if (character !== '\\') { at += 1; continue; }

    if (body[at + 1] === '\\') {
      if (!topLevel) { at += 2; continue; }
      let end = at + 2;
      if (body[end] === '*') end += 1;
      // Retain a row's optional spacing, e.g. \\\\[1ex] or \\\\*[2pt].
      let optionStart = end;
      while (/\s/.test(body[optionStart] ?? '') && optionStart < body.length) optionStart += 1;
      if (body[optionStart] === '[') {
        let optionBraces = 0;
        let comma = false;
        for (let optionEnd = optionStart + 1; optionEnd < body.length; optionEnd += 1) {
          if (body[optionEnd] === '\\') { optionEnd += 1; continue; }
          if (body[optionEnd] === '{') optionBraces += 1;
          if (body[optionEnd] === '}') optionBraces = Math.max(0, optionBraces - 1);
          if (body[optionEnd] === ',' && optionBraces === 0) comma = true;
          if (body[optionEnd] === ']' && optionBraces === 0) {
            // A commutator [A,B] belongs to the next row. TeX also accepts
            // decimal commas in dimensions, e.g. \\[0,5em].
            const argument = body.slice(optionStart + 1, optionEnd);
            if (!comma || /^\s*[+-]?\s*\d*,\d+\s*(?:[a-z]{2}|\\[a-z]+)\s*$/i.test(argument)) {
              end = optionEnd + 1;
            }
            break;
          }
        }
      }
      rows.push(body.slice(rowStart, at));
      separators.push(body.slice(at, end));
      rowStart = end;
      at = end;
      continue;
    }

    const command = body.slice(at).match(/^\\([A-Za-z@]+)/);
    if (!command) {
      // Escaped punctuation (\\%, \\{, \\}) does not start a comment or group.
      at += Math.min(2, body.length - at);
      continue;
    }
    const name = command[1];
    if (name === 'begin' || name === 'end') {
      const environment = body.slice(at + command[0].length).match(/^\s*\{([^{}]+)\}/);
      if (environment) {
        if (name === 'begin') environments.push(environment[1]);
        else if (environments[environments.length - 1] === environment[1]) environments.pop();
        at += command[0].length + environment[0].length;
        continue;
      }
    }
    if (name === 'left') fences += 1;
    else if (name === 'right') {
      fences = Math.max(0, fences - 1);
      closingDelimiter = at + command[0].length;
      while (/\s/.test(body[closingDelimiter] ?? '')) closingDelimiter++;
    }
    else if (name === 'begingroup' || name === 'bgroup') groups += 1;
    else if (name === 'endgroup' || name === 'egroup') groups = Math.max(0, groups - 1);
    else if (topLevel && (name === 'nonumber' || name === 'notag')) {
      numberingCommands.push({ from: at, to: at + command[0].length });
    }
    at += command[0].length;
  }
  // Deliberately keep an empty last row: Enter must leave somewhere to type.
  rows.push(body.slice(rowStart));
  return { rows, separators, columnSeparators, firstEquality, numberingCommands, endsInComment: comment };
}

/** Raw outer row bodies, excluding their \\\\ separators; an empty final row survives. */
export function splitAlignmentRows(body: string): string[] {
  return scanAlignment(body).rows;
}

/** Preserve row-break modifiers while editing the row structure. */
export function splitAlignmentStructure(body: string): { rows: string[]; separators: string[] } {
  const { rows, separators } = scanAlignment(body);
  return { rows, separators };
}

/** Raw outer cells of one row, preserving empty cells and all nested content. */
export function splitAlignmentColumns(row: string): string[] {
  const { columnSeparators } = scanAlignment(row);
  const columns: string[] = [];
  let start = 0;
  for (const separator of columnSeparators) {
    columns.push(row.slice(start, separator));
    start = separator + 1;
  }
  columns.push(row.slice(start));
  return columns;
}

function removeOuterNumbering(body: string): string {
  const { numberingCommands } = scanAlignment(body);
  let clean = '';
  let previous = 0;
  for (const command of numberingCommands) {
    clean += body.slice(previous, command.from);
    previous = command.to;
  }
  return clean + body.slice(previous);
}

// Both MathLive and TeX otherwise consume a leading bracket as a row-spacing
// argument. An empty group is invisible and makes the intended boundary explicit.
function protectRowStart(row: string, index: number): string {
  return index === 0 ? row : row.replace(/^(\s*)\[/, '$1{}[');
}

/**
 * Make all outer rows except the last unnumbered. Explicit row spacing, nested
 * structures and incomplete mathematics are retained. The result is idempotent.
 */
export function formatAlignBody(body: string): string {
  const { rows, separators } = scanAlignment(body);
  return rows.map((row, index) => {
    let clean = protectRowStart(removeOuterNumbering(row).trim(), index);
    const endsInComment = scanAlignment(clean).endsInComment;
    if (index < rows.length - 1) {
      clean += (endsInComment ? '\n' : clean ? ' ' : '') + '\\nonumber';
      return clean + ` ${separators[index]}\n`;
    }
    // Keep an enclosing \\end{aligned} from becoming part of a trailing comment.
    return clean + (endsInComment ? '\n' : '');
  }).join('');
}

/** Body for a visual aligned preview: suppress only outer numbering commands. */
export function previewAlignBody(body: string): string {
  const clean = removeOuterNumbering(body);
  const { rows, separators, endsInComment } = scanAlignment(clean);
  return rows.map((row, i) => protectRowStart(row, i) + (separators[i] ?? '')).join('') + (endsInComment ? '\n' : '');
}

export type FormulaAlignment = 'left' | 'center' | 'right' | 'equals';

/** MathLive adds an empty second cell even to rows with no alignment point. */
export function hasAlignmentPoint(body: string): boolean {
  return splitAlignmentRows(body).some(row => {
    const cells = splitAlignmentColumns(row);
    if (cells.length !== 2) return cells.length > 2;
    return removeOuterNumbering(cells[1]).replace(/%[^\r\n]*/g, '').trim() !== '';
  });
}

function joinLayoutCells(left: string, right: string): string {
  // Do not turn \alpha&x into the command \alphax, or consume a newline
  // that terminates a comment when removing a column separator.
  if (/\\[A-Za-z@]+$/.test(left) && /^[A-Za-z@]/.test(right)) return left + ' ' + right;
  if (!right || /^[ \t]/.test(right)) left = left.replace(/[ \t]+$/, '');
  return left + right;
}

/** Move a single outer & per row. Preserve user-defined multi-column layouts
 * as a unit, including rows that have fewer cells than their neighbours. */
export function layoutAlignment(body: string, mode: FormulaAlignment): string {
  const { rows, separators } = splitAlignmentStructure(body);
  const columns = rows.map(splitAlignmentColumns);
  if (columns.some(cells => cells.length > 2)) return body;
  return columns.map((cells, index) => {
    let row = cells.length === 2 ? joinLayoutCells(cells[0], cells[1]) : rows[index];
    if (mode === 'equals') {
      const { firstEquality } = scanAlignment(row);
      if (firstEquality < 0) row = rows[index];
      else row = row.slice(0, firstEquality) + '&' + row.slice(firstEquality);
    }
    if (row !== rows[index]) row = protectRowStart(row, index);
    return row + (separators[index] ?? '');
  }).join('');
}
