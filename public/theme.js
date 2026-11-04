(function () {
  var k = "ll_theme", t = null; try { t = localStorage.getItem(k); } catch (e) {}
  if (t !== "light" && t !== "dark") t = (window.matchMedia && matchMedia("(prefers-color-scheme: light)").matches) ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", t);
  window.setTheme = function (n, anim) {
    var h = document.documentElement; if (anim) { h.classList.add("tt"); setTimeout(function () { h.classList.remove("tt"); }, 400); }
    h.setAttribute("data-theme", n); try { localStorage.setItem(k, n); } catch (e) {}
    var m = document.querySelector("meta[name=theme-color]"); if (m) m.setAttribute("content", n === "dark" ? "#0a1020" : "#f1f4f9");
    var b = document.querySelectorAll("[data-themeset]"); for (var i = 0; i < b.length; i++) b[i].classList.toggle("on", b[i].getAttribute("data-themeset") === n);
    var tb = document.getElementById("theme"); if (tb) tb.setAttribute("aria-label", n === "dark" ? "Switch to light mode" : "Switch to dark mode");
  };
})();
