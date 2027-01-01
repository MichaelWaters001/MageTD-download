// Unlocks and downloads the game. The files on this site are encrypted by tools/site/publish.py, and only become
// readable here, in the tester's own browser. The password is never sent anywhere.
//
// files.json: the password makes one key (PBKDF2), which opens the random key that the game files are locked with (AES-GCM).
{
  const $ = id => document.getElementById(id);
  const AT_ONCE = 3;
  const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  const words = text => new TextEncoder().encode(text);
  let list = null, key = null;

  // The same as clean() in publish.py, so capitals and dashes don't matter.
  const clean = text => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

  function say(text, bad = false) {
    $("say").textContent = text;
    $("say").classList.toggle("bad", bad);
  }

  async function load() {
    const got = await fetch("files.json", { cache: "no-cache" });
    if (!got.ok) throw new Error("files.json " + got.status);
    list = await got.json();
    $("version").textContent = `Version ${list.version}, ${list.date}`;
  }

  async function unlock(password) {
    const from = await crypto.subtle.importKey("raw", words(clean(password)), "PBKDF2", false, ["deriveKey"]);
    const lock = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: bytes(list.salt), iterations: list.rounds },
      from, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(list.key_iv), additionalData: words(list.version) }, lock, bytes(list.key));
    return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  }

  async function part(file, i) {
    const name = `${file.id}-${String(i).padStart(3, "0")}.bin`;
    for (let left = 3; ; left--) {
      try {
        const got = await fetch(`files/${list.version}/${name}`);
        if (!got.ok) throw new Error(name + " " + got.status);
        const iv = new Uint8Array(12);
        iv[0] = file.number;
        new DataView(iv.buffer).setUint32(8, i);
        const open = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: words(`${list.version}/${name}/${file.parts}`) }, key, await got.arrayBuffer());
        return new Blob([open]); // Lets the browser move it out of memory.
      } catch (problem) {
        if (left <= 1) throw problem;
        await new Promise(r => setTimeout(r, 1500));
      }
    }
  }

  async function download(file, button) {
    const label = button.querySelector("span"), bar = button.querySelector("i"), was = label.textContent;
    const parts = new Array(file.parts);
    let next = 0, done = 0;
    button.disabled = true;
    say("Keep this page open until the download is done.");
    try {
      await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        while (next < file.parts) {
          const i = next++;
          parts[i] = await part(file, i);
          done++;
          bar.style.width = 100 * done / file.parts + "%";
          label.textContent = `Downloading, ${Math.round(100 * done / file.parts)}%`;
        }
      }));
      const whole = new Blob(parts, { type: file.type });
      if (whole.size !== file.size) throw new Error("size");
      const link = document.createElement("a");
      link.className = button.className;
      link.href = URL.createObjectURL(whole);
      link.download = file.name;
      link.append(Object.assign(document.createElement("span"), { textContent: `Save ${file.name} again` }));
      button.replaceWith(link); // Stays, in case the browser didn't save it by itself.
      link.click();
      say(`${file.name} is in your downloads. What to do next is on this page, under "${file.where}".`);
    } catch (problem) {
      console.error(problem);
      next = file.parts;
      button.disabled = false;
      bar.style.width = 0;
      label.textContent = was;
      say("The download stopped. Check your internet connection, reload this page and try again.", true);
    }
  }

  function show() {
    $("unlock").hidden = true;
    $("files").hidden = false;
    for (const file of list.files) {
      const b = document.createElement("button");
      b.className = "btn " + file.look;
      b.append(document.createElement("i"), Object.assign(document.createElement("span"), { textContent: `${file.title} (${Math.round(file.size / 1e6)} MB)` }));
      b.addEventListener("click", () => download(file, b));
      $("files").append(b);
    }
    $("files").querySelector("button").focus();
    say("Unlocked. Pick your version.");
  }

  $("show").addEventListener("change", () => $("password").type = $("show").checked ? "text" : "password");
  $("unlock").addEventListener("submit", async e => {
    e.preventDefault();
    $("open").disabled = true;
    say("Checking…");
    try {
      if (!list) await load();
      key = await unlock($("password").value);
      $("password").value = "";
      show();
    } catch (problem) {
      if (problem.name === "OperationError") say("That's not the password. Check the spelling and try again.", true);
      else {
        console.error(problem);
        say("The downloads can't be reached right now. Try again in a minute.", true);
      }
    }
    $("open").disabled = false;
  });
  $("inapp").hidden = !/; wv\)|FBAN|FBAV|Instagram|Discord/.test(navigator.userAgent);
  load().catch(() => {}); // Tried again on Unlock.
}
