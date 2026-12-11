# Plan: sort and filter the CSV column view

Status: draft 2026-12-11; not started. The number in the file name is the priority; rename to reorder.

## 1. What this is about

The CSV column view (docs/plans/executed/PLAN-csv-columns.md) shows the records in file order, all of them. Sorting
by columns exists only as Edit > Sort > By columns (docs/plans/executed/PLAN-sort-lines.md 3.5), which rewrites the
file. There is no way to look at the records in another order, or at only the records with certain values, without
changing the file.

## 2. The solution, in brief

Sort and filter only the view; the file stays as it is. A click on a column's header sorts the view by that column
(again: descending, a third time: off); Shift+click adds the column as a further key. A column's filter, in the
column's box (right-click on its header), keeps the records whose value is ticked in a list of the column's distinct
values, or that meet a condition (equals, contains, starts with; for numbers and dates also less than, greater than,
between). Filters on several columns combine with AND. The header shows each column's sort direction and key number
and a mark on a filtered column; the status bar shows "n of m rows".

## 3. Details

### 3.1 The view's order

- The view draws a list of record indexes (the shown rows: filtered, then sorted) instead of all records in file
  order. Everything that now takes a row index from the view (the cursor `csvCur`, the selection, the find bar's
  hits `csvHits`, `csvAt`, `csvReveal`, the scroll sync `csvLineMap`) goes through that list. Without a sort or
  filter the list is the identity and the view is as today.
- The scroll sync with the editor (preview <-> source line) holds only in file order; while sorted or filtered, the
  view follows the cursor's record, not the line position [how exactly: not yet worked out].
- Compared as Edit > Sort compares (`csvSortValue` in sort.js: by the column's type; empty values last). A stable
  sort, so equal records keep their file order.
- The header's click is now the start of a drag (move a column, size it at its edge); a click without movement
  sorts. The edge's grip does not sort.

### 3.2 The filter

- In the column's box (`csvColumnBox`), a Filter section: the value list (the column's distinct values as shown,
  with their counts, a search field above it, All / None) or a condition. Changes apply at once, as the box's other
  settings do.
- Conditions by the column's type: text: equals, contains, starts with, ends with (ignore case on by default);
  integer, decimal, date: =, <, >, between (the value read as the column reads it: `csvNumber`, `csvDate`);
  boolean: true / false. Empty / not empty for all.
- A column's value list and its condition: one or the other per column [or both, ANDed: not yet decided].
- Clear filter in the box; "Clear all filters and sort" in the view's right-click menu (`csvViewItems`).

### 3.3 Where it is kept

- With the tab, for the session (as the tab's scroll position): not in the column definition, since CSVW has no
  place for a view's sort or filter and a definition saved next to the file should not carry it.

### 3.4 Edits while sorted or filtered

- An edit in the editor re-reads the records (`csvData`); the sort and filter apply again to the new records. A
  record edited so that it no longer matches the filter drops out of the view.

### 3.5 Large files

- Sorting and filtering run over all records on the UI thread. For files under plan 51's large-file threshold that
  is [not yet measured]; above it, the work moves off the UI thread with plan 51.

### 3.6 Tests

- Unit (page, as the existing csv tests): sort by one and two keys, each direction, by type (numbers, dates,
  booleans, text), empty values last, stable for equal records; value-list filter, each condition per type, two
  columns ANDed; the row list maps cursor, selection and find hits correctly.
- In-app: header click cycles ascending, descending, off; Shift+click adds a key; the filter box narrows the view and
  the status bar count; the file text unchanged (`isClean`) after sorting and filtering; an edit while filtered.

## 4. Open questions

1. A column with both a value list and a condition: allow both (ANDed), or one or the other?
2. Should a view's sort be written to the file on request (as "Write the columns in this order" does for columns),
   handing it to Edit > Sort, or stay view-only?
