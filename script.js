/* ========= CONFIG ========= */
/* Tu API key (está expuesta en cliente; sólo para demo) */
const CAT_API_KEY = "live_UiTHW0pEyWvmlHCs06sqnr3UazV3Fdf8I3qasOkOGVkumI0DZrWovno4DQssBS7J";

/* ========= DB local (students) ========= */
const studentsDB = [
  { id: "S1", name: "Ana Pérez", age: 20, major: "Ingeniería de Sistemas", gpa: 4.2 },
  { id: "S2", name: "Juan Rodríguez", age: 22, major: "Matemáticas", gpa: 3.8 },
  { id: "S3", name: "Luisa Gómez", age: 21, major: "Ciberseguridad", gpa: 4.5 },
  { id: "S4", name: "Carlos Díaz", age: 23, major: "Diseño", gpa: 3.6 },
];

/* ========= Helpers DOM ========= */
const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));

/* ========= Construcción de queries ========= */
function buildCatsGraphQLQuery(selectedFields, limit){
  const fields = selectedFields.map(f => {
    if (f === 'breeds') return `breeds { id name }`;
    return f;
  }).join("\n    ");
  return `query {
  cats(limit: ${limit}) {
    ${fields}
  }
}`;
}
function buildStudentsGraphQLQuery(selectedFields){
  const fields = selectedFields.join("\n    ");
  return `query {
  students {
    ${fields}
  }
}`;
}

/* ========= Mini-ejecutor GraphQL-like (cliente) ========= */
async function executeGraphQLLike(queryStr){
  try {
    const normalized = queryStr.replace(/\r/g,'').replace(/\t/g,' ').trim();

    // CATS
    if (/cats\s*\(/i.test(normalized) || /\bcats\s*\{/i.test(normalized)){
      const limitMatch = normalized.match(/cats\s*\(\s*limit\s*:\s*(\d+)\s*\)/i);
      const limit = limitMatch ? Number(limitMatch[1]) : 6;
      const blockMatch = normalized.match(/cats[^{]*\{([\s\S]*?)\}\s*\}/i);
      let fields = [];
      if (blockMatch && blockMatch[1]) {
        fields = blockMatch[1].split('\n').map(s=>s.trim()).filter(Boolean).map(s=>{
          if (s.startsWith('breeds')) return 'breeds';
          return s.split(/\s/)[0];
        });
      }
      const data = await resolveCats({ limit });
      const mapped = data.map(item => {
        const obj = {};
        fields.forEach(f=>{
          if (f === 'breeds') obj.breeds = (item.breeds || []).map(b=>({ id: b.id, name: b.name }));
          else obj[f] = item[f];
        });
        return obj;
      });
      return { data: { cats: mapped } };
    }

    // STUDENTS
    if (/students\s*\{/i.test(normalized)){
      const blockMatch = normalized.match(/students\s*\{\s*([\s\S]*?)\}\s*\}/i);
      let fields = [];
      if (blockMatch && blockMatch[1]) {
        fields = blockMatch[1].split('\n').map(s=>s.trim()).filter(Boolean).map(s=>s.split(/\s/)[0]);
      } else {
        const simple = normalized.match(/students\s*\{\s*([\s\S]*?)\}/i);
        if (simple && simple[1]) fields = simple[1].split('\n').map(s=>s.trim()).filter(Boolean).map(s=>s.split(/\s/)[0]);
      }
      const data = resolveStudents();
      const mapped = data.map(item => {
        const obj = {};
        fields.forEach(f => { obj[f] = item[f]; });
        return obj;
      });
      return { data: { students: mapped } };
    }

    return { errors: [{ message: "Query no reconocida. Usa 'cats' o 'students'." }] };
  } catch (err){
    console.error("executeGraphQLLike error:", err);
    return { errors: [{ message: err.message || String(err) }] };
  }
}

/* ========= Resolvers ========= */
function resolveStudents(){
  return studentsDB;
}

async function resolveCats({ limit = 6 }){
  const url = `https://api.thecatapi.com/v1/images/search?limit=${encodeURIComponent(limit)}&has_breeds=1`;
  try {
    const resp = await fetch(url, {
      headers: {
        "x-api-key": CAT_API_KEY,
        "Accept": "application/json"
      }
    });
    if (!resp.ok) {
      const text = await resp.text().catch(()=>"");
      throw new Error(`TheCatAPI respondió ${resp.status}: ${text}`);
    }
    const data = await resp.json();
    return data.map(img => ({
      id: img.id || null,
      url: img.url || null,
      width: img.width ? Number(img.width) : null,
      height: img.height ? Number(img.height) : null,
      breeds: (img.breeds || []).map(b => ({ id: b.id, name: b.name }))
    }));
  } catch (err) {
    throw new Error(`Error al obtener cats: ${err.message}`);
  }
}

/* ========= UI wiring ========= */
document.addEventListener('DOMContentLoaded', () => {
  // Cats elements
  const catsCheckboxes = $$('.cats-panel .chk input[type="checkbox"]');
  const catsLimitInput = $('#cats-limit');
  const catsQueryPre = $('#cats-query');
  const catsResultPre = $('#cats-result');
  const catsGallery = $('#cats-gallery');

  $('#generate-cats-query').addEventListener('click', () => {
    const fields = catsCheckboxes.filter(c=>c.checked).map(c=>c.dataset.field);
    catsQueryPre.textContent = buildCatsGraphQLQuery(fields, Number(catsLimitInput.value || 6));
  });

  $('#fetch-cats').addEventListener('click', async () => {
    catsResultPre.textContent = '';
    catsGallery.innerHTML = '';
    try {
      const fields = catsCheckboxes.filter(c=>c.checked).map(c=>c.dataset.field);
      if (fields.length === 0) { catsResultPre.textContent = "Selecciona al menos 1 campo."; return; }
      const limit = Number(catsLimitInput.value) || 6;
      const q = buildCatsGraphQLQuery(fields, limit);
      catsQueryPre.textContent = q;
      catsResultPre.textContent = "Loading...";
      const res = await executeGraphQLLike(q);
      if (res.errors) {
        catsResultPre.textContent = JSON.stringify(res, null, 2);
        console.error("GraphQL-like errors:", res.errors);
        return;
      }
      catsResultPre.textContent = JSON.stringify(res.data, null, 2);

      // Render gallery cards
      const cats = res.data.cats || [];
      if (cats.length === 0) {
        catsGallery.innerHTML = "<em>No hay resultados</em>";
        return;
      }
      catsGallery.innerHTML = "";
      cats.forEach(c => {
        const card = document.createElement('div');
        card.className = 'card';
        if (c.url) {
          const img = document.createElement('img');
          img.src = c.url;
          img.alt = c.id || 'cat';
          card.appendChild(img);
        }
        const meta = document.createElement('div');
        meta.className = 'meta';
        const lines = [];
        if (c.id) lines.push(`ID: ${c.id}`);
        if (c.width) lines.push(`W: ${c.width}`);
        if (c.height) lines.push(`H: ${c.height}`);
        if (c.breeds && c.breeds.length) lines.push(`Breeds: ${c.breeds.map(b=>b.name).join(', ')}`);
        meta.textContent = lines.join(' • ');
        card.appendChild(meta);
        catsGallery.appendChild(card);
      });
    } catch (err){
      catsResultPre.textContent = `Error: ${err.message || String(err)}`;
      console.error("fetch-cats error:", err);
    }
  });

  // Students elements
  const studentsCheckboxes = $$('.students-panel .chk input[type="checkbox"]');
  const studentsQueryPre = $('#students-query');
  const studentsResultPre = $('#students-result');
  const studentsTableWrap = $('#students-table-wrap');

  $('#generate-students-query').addEventListener('click', () => {
    const fields = studentsCheckboxes.filter(c=>c.checked).map(c=>c.dataset.field);
    studentsQueryPre.textContent = buildStudentsGraphQLQuery(fields);
  });

  $('#fetch-students').addEventListener('click', async () => {
    studentsResultPre.textContent = '';
    studentsTableWrap.innerHTML = '';
    try {
      const fields = studentsCheckboxes.filter(c=>c.checked).map(c=>c.dataset.field);
      if (fields.length === 0) { studentsResultPre.textContent = "Selecciona al menos 1 campo."; return; }
      const q = buildStudentsGraphQLQuery(fields);
      studentsQueryPre.textContent = q;
      studentsResultPre.textContent = "Loading...";
      const res = await executeGraphQLLike(q);
      if (res.errors) {
        studentsResultPre.textContent = JSON.stringify(res, null, 2);
        console.error("GraphQL-like errors:", res.errors);
        return;
      }
      studentsResultPre.textContent = JSON.stringify(res.data, null, 2);

      // Render table (opción 1)
      const rows = res.data.students || [];
      if (rows.length === 0) { studentsTableWrap.innerHTML = "<em>No hay estudiantes</em>"; return; }

      const table = document.createElement('table');
      const thead = document.createElement('thead');
      const trh = document.createElement('tr');
      fields.forEach(f => {
        const th = document.createElement('th');
        th.textContent = f.toUpperCase();
        trh.appendChild(th);
      });
      thead.appendChild(trh);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      rows.forEach(r => {
        const tr = document.createElement('tr');
        fields.forEach(f => {
          const td = document.createElement('td');
          td.textContent = (r[f] !== undefined && r[f] !== null) ? String(r[f]) : '';
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      studentsTableWrap.appendChild(table);
    } catch (err) {
      studentsResultPre.textContent = `Error: ${err.message || String(err)}`;
      console.error("fetch-students error:", err);
    }
  });

  // generate initial queries
  $('#generate-cats-query').click();
  $('#generate-students-query').click();
});
