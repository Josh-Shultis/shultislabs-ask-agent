/* Ask ShultisLabs embeddable widget.
 * Usage: <script src="https://ask.shultislabs.com/widget.js" defer></script>
 * Optional: data-origin="https://shultislabs-ask-agent.joshshultis.workers.dev" to point at another deployment. */
(function () {
  if (window.__askShultisLabs) return; window.__askShultisLabs = true;
  var me = document.currentScript, base = (me && me.getAttribute("data-origin")) || (me ? new URL(me.src).origin : "https://ask.shultislabs.com");
  var css = "#asl-btn{position:fixed;right:20px;bottom:20px;z-index:2147483000;width:60px;height:60px;border-radius:16px;border:1px solid #19f27a;background:#07090b url(" + base + "/brand/s-mark.webp) center/70% no-repeat;box-shadow:0 0 24px rgba(25,242,122,.45);cursor:pointer}" +
    "#asl-btn:hover{transform:translateY(-2px)}#asl-frame{position:fixed;right:20px;bottom:92px;z-index:2147483000;width:min(420px,calc(100vw - 40px));height:min(640px,calc(100vh - 120px));border:1px solid #1d272d;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,.6),0 0 30px rgba(25,242,122,.15);background:#07090b;display:none}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  var b = document.createElement("button"); b.id = "asl-btn"; b.setAttribute("aria-label", "Ask ShultisLabs research guide"); b.title = "Ask ShultisLabs";
  var fr = null;
  b.onclick = function () {
    if (!fr) { fr = document.createElement("iframe"); fr.id = "asl-frame"; fr.title = "Ask ShultisLabs"; fr.src = base + "/?embed=1"; fr.setAttribute("referrerpolicy", "strict-origin"); document.body.appendChild(fr); }
    fr.style.display = fr.style.display === "block" ? "none" : "block";
  };
  document.body.appendChild(b);
})();
