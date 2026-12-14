// Loaded before app.js inside the Android app only.
// Makes the web app's browser-only features work inside a WebView.
(function () {
  var A = window.AndroidApp;
  if (!A) return;

  // Data Hub "Export Full Data" creates a Blob URL and clicks a download link.
  // WebView can't download blob: URLs, so hand the JSON to the app, which shows
  // the system "Save as" dialog.
  var blobs = new Map();
  var createObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (obj) {
    var url = createObjectURL(obj);
    if (obj instanceof Blob) blobs.set(url, obj);
    return url;
  };
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var blob = this.download && blobs.get(this.href);
    if (blob) {
      var name = this.download;
      blob.text().then(function (text) { A.saveFile(name, text); });
      return;
    }
    return click.call(this);
  };
})();
