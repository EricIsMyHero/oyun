/* Shared by the Lore and Codex sections. Keep a single copy of the register. */
let archiveRequest;

async function archiveFile(name) {
  const res = await fetch(`data/${name}.json`, {cache: 'no-cache'});
  if (!res.ok) throw new Error(`Could not load ${name} (${res.status})`);
  return res.json();
}

function loadArchive() {
  if (!archiveRequest) {
    archiveRequest = Promise.all([archiveFile('chronicle'), archiveFile('groups')])
      .then(([book, groups]) => ({
        book, groups, worlds: new Map(book.worlds.map(w => [w.code, w])),
      })).catch(error => {
        archiveRequest = null;
        throw error;
      });
  }
  return archiveRequest;
}

async function initInfo(entry) {
  const nav = document.getElementById('codex-nav');
  const content = document.getElementById('codex-content');
  if (!nav.children.length) {
    try {
      const [info, archive] = await Promise.all([archiveFile('info'), loadArchive()]);
      if (!nav.children.length) buildCodex(nav, content, info.sections, archive);
    } catch (error) {
      console.error('Codex load error', error);
      content.textContent = 'The Codex could not be loaded. Reopen this section to try again.';
      return;
    }
  }
  if (entry) nav.querySelector(`[data-entry="${entry}"]`)?.click();
}

function buildCodex(nav, content, entries, archive) {
  content.replaceChildren();
  function addEntry(label, idx, html) {
    const btn = document.createElement('button');
    btn.className = 'codex-nav-btn' + (idx === 0 ? ' active' : '');
    btn.dataset.entry = idx;
    btn.textContent = label;
    btn.onclick = () => activateCodexEntry(btn, idx);
    nav.appendChild(btn);
    const div = document.createElement('div');
    div.className = 'codex-entry' + (idx === 0 ? ' visible' : '');
    div.dataset.idx = idx;
    div.innerHTML = html;
    content.appendChild(div);
    return div;
  }
  entries.forEach((sec, i) => {
    const listHTML = (sec.list || []).map(item => {
      const parts = item.split(' - ');
      return parts.length > 1
        ? `<li class="codex-list-item"><strong>${parts[0]}</strong><span>${parts.slice(1).join(' - ')}</span></li>`
        : `<li class="codex-list-item"><span>${item}</span></li>`;
    }).join('');
    const div = addEntry(sec.heading, i, `
      <h3 class="codex-heading">${sec.heading}</h3>
      <p class="codex-para">${sec.content}</p>
      ${listHTML ? `<ul class="codex-list">${listHTML}</ul>` : ''}
    `);
    for (const table of sec.tables || []) div.appendChild(buildCodexTable(table));
    if (i === 0) {
      const factions = addEntry('Factions', 'groups', factionGrid(archive.groups));
      const input = factions.querySelector('input');
      const cards = factions.querySelectorAll('.group-card');
      const count = factions.querySelector('output');
      input.oninput = () => {
        const query = input.value.trim().toLowerCase();
        let visible = 0;
        cards.forEach((card, index) => {
          const group = archive.groups[index];
          card.hidden = ![group.name, ...group.members].some(name => name.toLowerCase().includes(query));
          if (!card.hidden) visible++;
        });
        count.textContent = visible ? `${visible} of ${cards.length}` : 'No matches';
      };
      addEntry('Worlds', 'worlds', `
        <h3 class="codex-heading">World directory</h3>
        <p class="codex-para">Each portal uses an eight-digit world code. The dial for time is separate.</p>
        <button type="button" class="archive-button" data-archive="lore">Read the history of Stagnantia</button>
        ${worldDirectory(archive.book.worlds)}`);
    }
  });
  bindReader(content, archive);
}

function factionGrid(groups) {
  return `<h3 class="codex-heading">Factions &amp; Groups</h3>
    <div class="archive-actions">
      <input type="search" aria-label="Find a faction or member" placeholder="Find a faction or member">
      <output>${groups.length} of ${groups.length}</output>
      <button type="button" class="archive-button" data-archive="lore">Read the Lore</button>
    </div>
    <div class="groups-grid">
      ${groups.map((g, index) => `
        <article class="group-card" style="--faction:${g.color}">
          <div class="group-meta">
            <i class="fa-solid ${g.icon}" aria-hidden="true"></i>
            <span>First record · ${g.arrivals[0].year}</span>
          </div>
          <h4 class="group-name">${modalEscape(g.name)}</h4>
          <p class="group-desc">${modalEscape(g.description)}</p>
          <div class="group-members">${g.members.map(modalEscape).join(' · ')}</div>
          <button type="button" class="expand-story" data-reader="${index}" aria-haspopup="dialog"
            aria-label="Expand story for ${modalEscape(g.name)}">Expand story
            <svg aria-hidden="true" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 7V2h5m2 0h5v5m0 2v5H9m-2 0H2V9"/></svg>
          </button>
        </article>`).join('')}
    </div>`;
}

function worldDirectory(worlds) {
  return `<ul class="world-directory">${worlds.map(w => `
    <li><code>${w.code}</code><h4>${modalEscape(w.name)}</h4>
    <p>${modalEscape(w.description)}</p></li>`).join('')}</ul>`;
}

function arrivalRecord(archive, arrival, groupIndex) {
  const {worlds, groups, book} = archive;
  const {year, world, members, journeys} = arrival;
  const source = worlds.get(world);
  const label = arrival.registration ? 'Faction registration' : book.home === world ? 'Local record' : 'From ' + source.name;
  const via = worlds.get(arrival.via);
  return `<li class="arrival">
    <time>${year}</time><div>
      ${groupIndex === undefined ? '' : `<button type="button" data-reader="${groupIndex}" aria-haspopup="dialog">${modalEscape(groups[groupIndex].name)}</button>`}
      <p>${members.map(modalEscape).join(' · ')}</p>
      <small>${modalEscape(label)} · <code>${source.code}</code>
        ${via ? `via ${modalEscape(via.name)} · <code>${via.code}</code>` : ''}</small>
      ${(journeys || []).map(j => `<div class="journey"><strong>${modalEscape(j.traveller)}</strong> left ${modalEscape(source.name)} in ${j.departureYear}.
        The ${j.trialYear} trial sent them to <strong>${modalEscape(worlds.get(j.wokeIn).name)}</strong>
        <code>${j.wokeIn}</code>. The Crown abducted them to Stagnantia in ${year}.</div>`).join('')}
    </div></li>`;
}

function bindReader(container, archive) {
  const reader = document.getElementById('faction-reader');
  const body = reader.querySelector('.reader-body');
  reader.querySelector('button').onclick = () => reader.close();
  container.addEventListener('click', event => {
    const btn = event.target.closest('[data-reader]');
    if (!btn) return;
    const group = archive.groups[btn.dataset.reader];
    reader.querySelector('h2').textContent = group.name;
    reader.style.setProperty('--faction', group.color);
    body.innerHTML = `<div class="group-members">${group.members.map(modalEscape).join(' · ')}</div>
      <div class="story-prose">${modalEscape(group.story)}</div>
      <h3>Arrival register</h3>
      <ol>${group.arrivals.map(arrival => arrivalRecord(archive, arrival)).join('')}</ol>`;
    reader.showModal();
    body.scrollTop = 0;
  });
}

async function initLore(entry) {
  await buildChronicle();
  if (entry === 'arrivals' && currentSection === 'lore') {
    document.getElementById('arrival-register')?.scrollIntoView({behavior: 'instant'});
  }
}

async function buildChronicle() {
  const container = document.getElementById('chronicle');
  if (container.childElementCount) return;
  try {
    const archive = await loadArchive();
    if (container.childElementCount) return;
    const {book, groups} = archive;
    const records = groups.flatMap((g, index) => g.arrivals.map(arrival => ({arrival, index})))
      .sort((a, b) => a.arrival.year - b.arrival.year);
    container.innerHTML = `
      <div class="chapter-layout">
        <nav class="chapter-nav" aria-label="Chapters">
          ${book.chapters.map((c, i) => `<button type="button" data-jump="chapter-${i}">${modalEscape(c.title)}</button>`).join('')}
          <button type="button" data-jump="arrival-register">Arrival register</button>
        </nav>
        <div>${book.chapters.map((c, i) => `
          <article class="chronicle-chapter" id="chapter-${i}">
            <div class="section-eyebrow">${c.years}</div>
            <h3>${modalEscape(c.title)}</h3>
            <div class="story-prose">${modalEscape(c.text)}</div>
          </article>`).join('')}
        </div>
      </div>
      <section id="arrival-register">
        <p class="section-eyebrow">The clerk’s copy · ${book.home}</p>
        <h3 class="codex-heading">Arrival register</h3>
        <p class="codex-para">The clerk grouped arrivals by faction and year, using the calendar of Stagnantia. For locals, the year marks their first appearance in the arena district. Faction registrations mark the year of enrollment when the arrival date is unknown. Select a faction to read how its members came here.</p>
        <details><summary>World directory · ${book.worlds.length} worlds</summary>${worldDirectory(book.worlds)}</details>
        <div class="archive-actions">
          <select aria-label="Filter arrivals by faction">
            <option value="">All ${groups.length} factions</option>
            ${groups.map((g, i) => `<option value="${i}">${modalEscape(g.name)}</option>`).join('')}
          </select>
          <button type="button" class="archive-button" data-archive="groups">Faction stories</button>
        </div>
        <ol tabindex="0" aria-label="Arrivals in chronological order"></ol>
      </section>`;
    const list = container.querySelector('ol');
    const select = container.querySelector('select');
    const displayArrivals = () => {
      list.innerHTML = records.filter(({index}) => !select.value || String(index) === select.value)
        .map(({arrival, index}) => arrivalRecord(archive, arrival, index)).join('');
      list.scrollTop = 0;
    };
    displayArrivals();
    select.onchange = displayArrivals;
    bindReader(container, archive);
  } catch (error) {
    console.error('Chronicle load error', error);
    container.textContent = 'The register could not be loaded. Reopen Lore to try again.';
  }
}

function navigateArchive(event) {
  const button = event.target.closest('button');
  if (!button) return;
  const {jump, archive} = button.dataset;
  if (jump) document.getElementById(jump)?.scrollIntoView({behavior: 'instant'});
  if (archive === 'lore') switchSection('lore');
  if (archive === 'groups') switchSection('info', 'groups');
}

document.getElementById('lore-section').addEventListener('click', navigateArchive);
document.getElementById('info-section').addEventListener('click', navigateArchive);

function buildCodexTable({ title, columns, rows }) {
  const details = document.createElement('details');
  details.className = 'codex-table-panel';
  const summary = document.createElement('summary');
  summary.textContent = title;
  const scroll = document.createElement('div');
  scroll.className = 'codex-table-scroll';
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', title);

  const table = document.createElement('table');
  const header = table.createTHead().insertRow();
  for (const label of columns) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    header.appendChild(cell);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = row[0];
    line.appendChild(heading);
    for (const value of row.slice(1)) {
      line.insertCell().textContent = value ?? '—';
    }
  }
  scroll.appendChild(table);
  details.append(summary, scroll);
  return details;
}

/* ── Switch visible codex entry ── */
function activateCodexEntry(activeBtn, idx) {
  document.querySelectorAll('.codex-nav-btn').forEach(b => b.classList.remove('active'));
  activeBtn.classList.add('active');
  const nav = activeBtn.parentElement;
  if (nav.scrollWidth > nav.clientWidth) {
    nav.scrollLeft = activeBtn.offsetLeft - nav.offsetLeft - 8;
  }

  document.querySelectorAll('.codex-entry').forEach(e => e.classList.remove('visible'));
  document.querySelector(`.codex-entry[data-idx="${idx}"]`)?.classList.add('visible');
}
