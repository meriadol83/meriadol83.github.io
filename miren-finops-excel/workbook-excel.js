/*
 * Miren FinOps & Invoice for Microsoft Excel — real Office.js workbook adapter.
 * Implements the small async workbook interface used by services.js on top of
 * `Excel.run` (Office.js). Nothing leaves the open workbook: no fetch, no XHR.
 */
(function (global) {
  'use strict';

  function ExcelWorkbook() {}

  ExcelWorkbook.isAvailable = function () {
    return typeof Excel !== 'undefined' && typeof Excel.run === 'function';
  };

  function alignH(v) {
    var s = String(v || '').toLowerCase();
    if (s === 'right') return 'Right';
    if (s === 'center') return 'Center';
    if (s === 'left') return 'Left';
    return v;
  }

  function alignV(v) {
    var s = String(v || '').toLowerCase();
    if (s === 'top') return 'Top';
    if (s === 'center') return 'Center';
    if (s === 'bottom') return 'Bottom';
    return v;
  }

  function applyFormat(rng, p) {
    var f = rng.format;
    if (p.bold !== undefined) f.font.bold = !!p.bold;
    if (p.size !== undefined) f.font.size = p.size;
    if (p.color) f.font.color = p.color;
    if (p.fill) f.fill.color = p.fill;
    if (p.hAlign) f.horizontalAlignment = alignH(p.hAlign);
    if (p.vAlign) f.verticalAlignment = alignV(p.vAlign);
    if (p.wrap !== undefined) f.wrapText = !!p.wrap;
    if (p.numFmt) {
      var rc = rng.rowCount, cc = rng.columnCount;
      if (rc === 1 && cc === 1) {
        rng.numberFormat = [[p.numFmt]];
      } else {
        var m = [];
        for (var r = 0; r < rc; r++) {
          var row = [];
          for (var c = 0; c < cc; c++) row.push(p.numFmt);
          m.push(row);
        }
        rng.numberFormat = m;
      }
    }
  }

  function applyOp(ctx, getSheet, op) {
    var sh = getSheet(op.sheet);
    switch (op.type) {
      case 'values':
        sh.getRange(op.addr).values = op.values;
        break;
      case 'formulas':
        sh.getRange(op.addr).formulas = op.formulas;
        break;
      case 'merge':
        sh.getRange(op.addr).merge();
        break;
      case 'format':
        applyFormat(sh.getRange(op.addr), op.props || {});
        break;
      case 'rowHeight':
        sh.getRange('A' + op.row).format.rowHeight = op.height;
        break;
      case 'colWidth':
        sh.getRange(op.col + '1').format.columnWidth = op.width;
        break;
      case 'border': {
        var b = sh.getRange(op.addr).format.borders.getItem(op.edge);
        b.style = op.style || 'Continuous';
        b.color = op.color || '#CBD5E1';
        break;
      }
      case 'freeze':
        sh.freezePanes.freezeRows(op.rows || 1);
        break;
      case 'clear':
        sh.getUsedRange().clear('Contents');
        break;
      case 'activate':
        sh.activate();
        break;
      case 'hideGridlines':
        sh.showGridlines = false;
        break;
      case 'tabColor':
        sh.tabColor = op.color;
        break;
      default:
        break;
    }
  }

  var SOFT_OPS = { format: 1, merge: 1, border: 1, rowHeight: 1, colWidth: 1, freeze: 1, hideGridlines: 1, tabColor: 1, activate: 1, clear: 1 };

  ExcelWorkbook.prototype.sheetNames = function () {
    return Excel.run(function (ctx) {
      var sheets = ctx.workbook.worksheets;
      sheets.load('items/name');
      return ctx.sync().then(function () {
        return sheets.items.map(function (s) { return s.name; });
      });
    });
  };

  ExcelWorkbook.prototype.addSheet = function (name) {
    return Excel.run(function (ctx) {
      ctx.workbook.worksheets.add(name);
      return ctx.sync();
    });
  };

  ExcelWorkbook.prototype.readValues = function (name) {
    return Excel.run(function (ctx) {
      var ws = ctx.workbook.worksheets.getItemOrNullObject(name);
      ws.load('name');
      return ctx.sync().then(function () {
        if (ws.isNullObject) return null;
        var ur = ws.getUsedRangeOrNullObject(true);
        ur.load('values');
        return ctx.sync().then(function () {
          if (ur.isNullObject) return [];
          return ur.values;
        });
      });
    });
  };

  ExcelWorkbook.prototype.activateSheet = function (name) {
    return Excel.run(function (ctx) {
      ctx.workbook.worksheets.getItem(name).activate();
      return ctx.sync();
    });
  };

  ExcelWorkbook.prototype.write = function (ops) {
    return Excel.run(function (ctx) {
      var sheets = ctx.workbook.worksheets;
      var cache = {};
      function getSheet(name) {
        if (!cache[name]) cache[name] = sheets.getItem(name);
        return cache[name];
      }
      (ops || []).forEach(function (op) {
        if (SOFT_OPS[op.type]) {
          try { applyOp(ctx, getSheet, op); } catch (e) { /* optional formatting — keep going */ }
        } else {
          applyOp(ctx, getSheet, op);
        }
      });
      return ctx.sync();
    });
  };

  global.MirenExcelWorkbook = ExcelWorkbook;
})(typeof window !== 'undefined' ? window : this);
