/* Miren FinOps & Invoice for Microsoft Excel — bootstrap.
 * Inside Excel: waits for Office.onReady and binds the real Office.js workbook
 * adapter. Outside Excel (plain browser preview, local QA with ?mock=1): binds
 * the in-memory workbook adapter so the sidebar can be explored without Excel.
 */
(function (global) {
  'use strict';

  function wantMock() {
    if (global.MIREN_MOCK === true) return true;
    try {
      var q = new URLSearchParams(global.location ? global.location.search : '');
      return q.get('mock') === '1';
    } catch (e) {
      return false;
    }
  }

  function startWith(wb) {
    var api = global.MirenServices.createApi(wb);
    global.MirenApi = api;
    global.MirenApp.start(api);
  }

  if (wantMock()) {
    startWith(new global.MirenMockWorkbook());
    return;
  }

  if (typeof Office !== 'undefined' && typeof Office.onReady === 'function') {
    Office.onReady(function () {
      if (typeof Excel !== 'undefined' && Excel.run) {
        startWith(new global.MirenExcelWorkbook());
      } else {
        // Office.js loaded but this host is not Excel (e.g. opened in a browser tab).
        startWith(new global.MirenMockWorkbook());
      }
    });
  } else {
    startWith(new global.MirenMockWorkbook());
  }
})(typeof window !== 'undefined' ? window : this);
