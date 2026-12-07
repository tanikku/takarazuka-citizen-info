// まちカルテ一覧の絞り込み（純粋なJavaScript、外部ライブラリ不使用）。
// JavaScriptが動かない環境でも、一覧は全件表示のまま使える。
(function () {
  "use strict";
  var input = document.getElementById("area-filter");
  var table = document.getElementById("area-table");
  var status = document.getElementById("area-filter-status");
  if (!input || !table) return;
  // 絞り込み欄はJavaScriptが動くときだけ表示する（動かない環境では全件の一覧だけを見せる）
  var box = document.getElementById("area-filter-box");
  if (box) box.hidden = false;
  var rows = Array.prototype.slice.call(table.querySelectorAll("tbody tr"));

  // 空白は入力側だけ取り除く（一覧側の空白は町丁目名の区切りなので残し、名前をまたいだ誤一致を防ぐ）
  function normalize(s) {
    var n = String(s || "");
    if (n.normalize) n = n.normalize("NFKC");
    // 「ケ」「ヶ」「が」などの表記ゆれを「ガ」に寄せる（市の表記は「泉ガ丘」など）
    return n.replace(/[ケヶケがヵ]/g, "ガ").replace(/(\d+)ちょうめ/g, "$1丁目");
  }

  function apply() {
    var q = normalize(input.value).replace(/\s+/g, "");
    var shown = 0;
    rows.forEach(function (tr) {
      var hit = !q || normalize(tr.getAttribute("data-q")).indexOf(q) !== -1;
      tr.hidden = !hit;
      if (hit) shown++;
    });
    if (status) status.textContent = !q ? "" : shown > 0 ? shown + "件の町名が見つかりました" : "該当する町名が見つかりません。町名の一部（例：中山、仁川）で探してください";
  }

  input.addEventListener("input", apply);
})();
