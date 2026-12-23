/*
 * Miren FinOps & Invoice for Microsoft Excel — in-memory workbook adapter.
 * Same interface as workbook-excel.js, used for browser previews (taskpane.html
 * opened outside Excel) and for the headless Chromium QA suite.
 */
(function (global) {
  'use strict';

  function colToNum(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
    return n;
  }

  function parseAddr(addr) {
    var parts = String(addr).split(':');
    var a = parts[0].match(/^([A-Z]+)(\d+)$/);
    var b = (parts[1] || parts[0]).match(/^([A-Z]+)(\d+)$/);
    if (!a || !b) throw new Error('Bad address: ' + addr);
    return { r1: +a[2], c1: colToNum(a[1]), r2: +b[2], c2: colToNum(b[1]) };
  }

  function key(r, c) { return r + ',' + c; }

  function MockSheet(name) {
    this.name = name;
    this.cells = {};
    this.merges = [];
    this.colWidths = {};
    this.rowHeights = {};
    this.freezeRows = 0;
    this.gridlines = true;
    this.tabColor = null;
  }

  MockSheet.prototype.cell = function (r, c, create) {
    var k = key(r, c);
    if (!this.cells[k] && create) this.cells[k] = {};
    return this.cells[k];
  };

  MockSheet.prototype.usedBounds = function () {
    var minR = Infinity, minC = Infinity, maxR = 0, maxC = 0;
    var self = this;
    Object.keys(this.cells).forEach(function (k) {
      var p = k.split(',');
      var r = +p[0], c = +p[1];
      var x = self.cells[k];
      var hasVal = (x.v !== undefined && x.v !== null && x.v !== '') || (x.f !== undefined && x.f !== '');
      if (!hasVal) return;
      if (r < minR) minR = r;
      if (c < minC) minC = c;
      if (r > maxR) maxR = r;
      if (c > maxC) maxC = c;
    });
    if (maxR === 0) return null;
    return { r1: minR, c1: minC, r2: maxR, c2: maxC };
  };

  MockSheet.prototype.getValue = function (r, c) {
    var x = this.cells[key(r, c)];
    if (!x) return null;
    if (x.v !== undefined) return x.v;
    if (x.f !== undefined) return x.f;
    return null;
  };

  MockSheet.prototype.getFormula = function (r, c) {
    var x = this.cells[key(r, c)];
    return x && x.f !== undefined ? x.f : null;
  };

  MockSheet.prototype.getCell = function (r, c) {
    return this.cells[key(r, c)] || null;
  };

  /* ------------------------------------------------------------------ */

  function MockWorkbook() {
    this.sheets = {};
    this.order = [];
    this.activeSheetName = null;
    this.addSheet('Sheet1');
  }

  MockWorkbook.prototype.sheetNames = function () {
    return Promise.resolve(this.order.slice());
  };

  MockWorkbook.prototype.getSheet = function (name) {
    return this.sheets[name] || null;
  };

  MockWorkbook.prototype.addSheet = function (name) {
    if (this.sheets[name]) return Promise.reject(new Error('Sheet already exists: ' + name));
    var sh = new MockSheet(name);
    this.sheets[name] = sh;
    this.order.push(name);
    return Promise.resolve(name);
  };

  MockWorkbook.prototype.activateSheet = function (name) {
    if (!this.sheets[name]) return Promise.reject(new Error('Sheet not found: ' + name));
    this.activeSheetName = name;
    return Promise.resolve();
  };

  MockWorkbook.prototype.readValues = function (name) {
    var sh = this.sheets[name];
    if (!sh) return Promise.resolve(null);
    var b = sh.usedBounds();
    if (!b) return Promise.resolve([]);
    var out = [];
    for (var r = b.r1; r <= b.r2; r++) {
      var row = [];
      for (var c = b.c1; c <= b.c2; c++) row.push(sh.getValue(r, c));
      out.push(row);
    }
    return Promise.resolve(out);
  };

  MockWorkbook.prototype.write = function (ops) {
    var self = this;
    try {
      (ops || []).forEach(function (op) {
        var sh = self.sheets[op.sheet];
        if (!sh) throw new Error('Sheet not found: ' + op.sheet);
        if (op.type === 'values') {
          var a = parseAddr(op.addr);
          for (var i = 0; i < op.values.length; i++) {
            for (var j = 0; j < op.values[i].length; j++) {
              var cell = sh.cell(a.r1 + i, a.c1 + j, true);
              cell.v = op.values[i][j];
              delete cell.f;
            }
          }
        } else if (op.type === 'formulas') {
          var af = parseAddr(op.addr);
          for (var fi = 0; fi < op.formulas.length; fi++) {
            for (var fj = 0; fj < op.formulas[fi].length; fj++) {
              var cf = sh.cell(af.r1 + fi, af.c1 + fj, true);
              cf.f = op.formulas[fi][fj];
              delete cf.v;
            }
          }
        } else if (op.type === 'merge') {
          sh.merges.push(parseAddr(op.addr));
        } else if (op.type === 'format') {
          var afm = parseAddr(op.addr);
          var p = op.props || {};
          for (var fr = afm.r1; fr <= afm.r2; fr++) {
            for (var fc = afm.c1; fc <= afm.c2; fc++) {
              var cfm = sh.cell(fr, fc, true);
              Object.keys(p).forEach(function (k) { cfm[k] = p[k]; });
            }
          }
        } else if (op.type === 'rowHeight') {
          sh.rowHeights[op.row] = op.height;
        } else if (op.type === 'colWidth') {
          sh.colWidths[op.col] = op.width;
        } else if (op.type === 'border') {
          var ab = parseAddr(op.addr);
          for (var br = ab.r1; br <= ab.r2; br++) {
            for (var bc = ab.c1; bc <= ab.c2; bc++) {
              var cb = sh.cell(br, bc, true);
              cb['border' + op.edge] = { style: op.style, color: op.color };
            }
          }
        } else if (op.type === 'freeze') {
          sh.freezeRows = op.rows || 1;
        } else if (op.type === 'clear') {
          Object.keys(sh.cells).forEach(function (k) { delete sh.cells[k].v; delete sh.cells[k].f; });
          sh.merges = [];
        } else if (op.type === 'activate') {
          self.activeSheetName = sh.name;
        } else if (op.type === 'hideGridlines') {
          sh.gridlines = false;
        } else if (op.type === 'tabColor') {
          sh.tabColor = op.color;
        }
      });
    } catch (e) {
      return Promise.reject(e);
    }
    return Promise.resolve();
  };

  global.MirenMockWorkbook = MockWorkbook;
  global.MirenMockSheet = MockSheet;
})(typeof window !== 'undefined' ? window : this);
