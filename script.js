const sections=[...document.querySelectorAll('.section')];
console.count('SCRIPT INITIALIZED');
const nav=document.getElementById('nav');
const menuBtn=document.getElementById('menuBtn');
let scanCompletionLockUntil = 0;
function showSection(id, userInitiated = false) {
  // Ignore accidental automatic Home navigation immediately after a scan.
  // Explicit clicks on the navigation remain allowed.
  if (id === 'home' && !userInitiated && Date.now() < scanCompletionLockUntil) {
    console.warn('Ignored automatic Home navigation immediately after scan completion.');
    return;
  }
  console.trace('SECTION NAVIGATION TRACE');
  console.log('Opening section:', id);

  sections.forEach(section => {
    section.classList.toggle('active', section.id === id);
  });

  document.querySelectorAll('#nav button').forEach(button => {
    button.classList.toggle(
      'active',
      button.dataset.section === id
    );
  });

  nav.classList.remove('open');

  if (id === 'dashboard') startDashboard();
  if (id === 'monitoring') startMonitoring();

  if (id === 'analysis') {
    const analysisSection = document.getElementById('analysis');

    console.log('Analysis section found:', !!analysisSection);
    console.log('Analysis section visible:', analysisSection?.classList.contains('active'));

function generateSymptomsFromReadings(scan) {
    if (!scan) {
        return "Complete a One-Drop Scan to generate possible related symptoms.";
    }

    const symptoms = [];

    const getNumber = (value) => {
        if (value === null || value === undefined || value === "") {
            return null;
        }

        const number = Number(value);
        return Number.isFinite(number) ? number : null;
    };

    const glucose = getNumber(scan.glucose);
    const hemoglobin = getNumber(scan.hemoglobin);
    const cholesterol = getNumber(scan.cholesterol);
    const crp = getNumber(scan.crp);
    const viscosity = getNumber(scan.viscosity);
    const flow = getNumber(scan.flow);

    // Use the existing prototype screening thresholds.
    if (glucose !== null && (glucose > 110 || glucose < 70)) {
        symptoms.push(
            "Glucose reading is outside the prototype screening range. Ask about unusual thirst, frequent urination, or fatigue; these symptoms cannot be confirmed from this reading alone."
        );
    }

    if (hemoglobin !== null && hemoglobin < 12) {
        symptoms.push(
            "Hemoglobin is below the prototype screening threshold. Ask about tiredness, weakness, or shortness of breath."
        );
    }

    if (cholesterol !== null && cholesterol > 200) {
        symptoms.push(
            "Cholesterol is above the prototype screening threshold. High cholesterol usually has no noticeable symptoms, so clinical assessment may be needed."
        );
    }

    if (crp !== null && crp > 3) {
        symptoms.push(
            "CRP is above the prototype screening threshold. Ask about recent fever, pain, or signs of inflammation; this reading alone cannot identify the cause."
        );
    }

    if (viscosity !== null && viscosity > 4.2) {
        symptoms.push(
            "Viscosity is above the prototype screening threshold. Review this result with a clinician; a specific symptom cannot be determined from this reading alone."
        );
    }

    if (flow !== null && (flow < 4.2 || flow > 6.5)) {
        symptoms.push(
            "Flow is outside the prototype screening range. Further clinical interpretation is needed before associating it with symptoms."
        );
    }

    return symptoms.length
        ? symptoms.map((item, index) => `${index + 1}. ${item}`).join("\n\n")
        : "No readings triggered the prototype's symptom-review rules. This does not rule out symptoms or a health condition.";
}

    try {
      loadLatestScanIntoAI();
    } catch (error) {
      console.error('AI Analysis loading error:', error);
    }
  }

  window.scrollTo({ top: 0, behavior: 'auto' });
}
document.querySelectorAll('#nav button').forEach(b=>b.addEventListener('click',()=>showSection(b.dataset.section, true)));
menuBtn.addEventListener('click',()=>nav.classList.toggle('open'));

/* ---------- BACKEND API INTEGRATION ---------- */
const API_BASE='http://127.0.0.1:5000';
async function apiGet(path){const r=await fetch(API_BASE+path); if(!r.ok) throw new Error('API '+r.status); return r.json();}
async function apiPost(path,data){const r=await fetch(API_BASE+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}); if(!r.ok) throw new Error('API '+r.status); return r.json();}

async function syncBackendResults() {
  try {
    const rows = await apiGet('/api/results');

    if (!Array.isArray(rows) || rows.length === 0) {
      console.warn('No backend results returned; keeping local results.');
      return;
    }

    // Keep backend history separate until its record format
    // and sample IDs have been verified.
    localStorage.setItem(
      'incBackendResults',
      JSON.stringify(rows)
    );

    console.log('Backend results fetched:', rows.length);
  } catch (error) {
    console.warn(
      'Backend results unavailable; keeping local history:',
      error.message
    );
  }
}
apiGet('/api/health').then(()=>{const n=document.querySelector('.doctor-chip'); if(n){n.title='Backend connected · Flask + SQLite';}}).catch(()=>{});


let results=JSON.parse(localStorage.getItem('incResultsFinal')||'[]');
if(!results.length)results=[
{id:'AN-25984',risk:'High',conf:86,insight:'Multi-parameter pattern requires clinical review.',date:'2026-10-04'},
{id:'AN-19402',risk:'High',conf:82,insight:'Elevated inflammatory indicators.',date:'2026-10-03'},
{id:'AN-14102',risk:'Moderate',conf:76,insight:'Metabolic indicators need monitoring.',date:'2026-10-02'},
{id:'AN-14100',risk:'Low',conf:91,insight:'Parameters within prototype range.',date:'2026-10-01'},
{id:'AN-14099',risk:'Low',conf:93,insight:'Stable biomarker profile.',date:'2026-09-30'}
];
let currentFilter='All',newSessionCount=0;
function renderHistory(){
 const el=document.getElementById('history'); if(!el)return;
 const list=currentFilter==='All'?results:results.filter(x=>x.risk===currentFilter);
 el.innerHTML=list.map(x=>`<div class="history-row"><span>${x.id}</span><span>${x.date}</span><span class="risk-pill ${x.risk.toLowerCase()}">${x.risk} · ${x.conf}%</span><span>${x.insight}</span><span>› Details</span></div>`).join('')||'<div style="padding:25px;color:#718792">No results in this filter.</div>';
 document.getElementById('totalAnalyses').textContent=results.length+4;
 document.getElementById('newSessionCount').textContent=newSessionCount;
}
document.querySelectorAll('.filter').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.filter').forEach(x=>x.classList.remove('active'));b.classList.add('active');currentFilter=b.dataset.filter;renderHistory()}));
renderHistory();
syncBackendResults();

/* ---------- ONE-DROP SCAN: readings update every 3 seconds ---------- */
let scanRunning=false,scanTimer=null,scanValues=[94,95,94,96,95,97],scanStartedAt=0;
const scanMessages=['Collecting blood sample…','Activating nano-biosensor…','Detecting biomarker signals…','Processing sensor signals…','Extracting biomarker features…','Running AI analysis…','Generating early-risk profile…'];
function setPipeline(pct){const stage=Math.min(6,Math.floor(pct/100*7));for(let i=1;i<=7;i++){const el=document.getElementById('p'+i);el.classList.toggle('active',i===stage+1);el.classList.toggle('done',i<stage+1)}}
function drawScanGraph(){const vals=scanValues.slice(-20),min=Math.min(...vals)-3,max=Math.max(...vals)+3;const pts=vals.map((v,i)=>{const x=i/(vals.length-1)*500,y=200-((v-min)/(max-min))*160;return `${x.toFixed(1)},${y.toFixed(1)}`}).join(' ');document.getElementById('liveScanGraph').setAttribute('points',pts)}
function updateScanReading(){
  const last = scanValues.at(-1);

  // Live One-Drop Scan readings
  const g = Math.max(82, Math.min(115, last + (Math.random() - 0.5) * 4));
  const hb = 13.8 + (Math.random() - 0.5) * 0.18;
  const v = 3.8 + (Math.random() - 0.5) * 0.12;
  const f = 5.4 + (Math.random() - 0.5) * 0.18;

  scanValues.push(g);
  if(scanValues.length > 25) scanValues.shift();

  // Display live readings
  document.getElementById('liveGlucose').textContent = g.toFixed(0);
  document.getElementById('liveHb').textContent = hb.toFixed(1);
  document.getElementById('liveVisc').textContent = v.toFixed(1);
  document.getElementById('liveFlow').textContent = f.toFixed(1);

  document.getElementById('liveSampleState').textContent = 'Detected';
  document.getElementById('liveSignalQuality').textContent =
    (Math.random() > 0.1 ? 'Good' : 'Fair');
  document.getElementById('liveAIState').textContent = 'Processing';

  document.getElementById('dashViscosity').textContent =
    v.toFixed(2) + ' cP';

  document.getElementById('dashFlow').textContent =
    f.toFixed(1) + ' mL/min';

  drawScanGraph();
}
function getScreeningDetails(g,h,c,v,cr,f){
 const items=[];
 items.push({name:'Glucose / metabolic risk', detail:`Glucose ${g} mg/dL`, level:(g>110||g<70)?'Review':'Low risk'});
 items.push({name:'Hemoglobin / anemia screening', detail:`Hemoglobin ${h} g/dL`, level:h<12?'Review':'Low risk'});
 items.push({name:'Lipid / cardiovascular risk', detail:`Cholesterol ${c} mg/dL`, level:c>200?'Review':'Low risk'});
 items.push({name:'Inflammation screening', detail:`CRP ${cr} mg/L`, level:cr>3?'Review':'Low risk'});
 items.push({name:'Blood viscosity', detail:`${v.toFixed(1)} cP`, level:(v>4.2||v<3.0)?'Review':'Low risk'});
 items.push({name:'Blood-flow screening', detail:`${f.toFixed(1)} mL/min`, level:(f<4.2||f>6.5)?'Review':'Low risk'});
 return items;
}
function buildWellnessPlan(){
 return [
  ['Yoga & gentle movement','Choose comfortable, moderate yoga, stretching or walking for general wellness; use a qualified instructor when needed.'],
  ['Breathing & relaxation','Slow breathing, relaxation practice or mindfulness may support stress management and general well-being.'],
  ['Exercise routine','Maintain regular, appropriate physical activity and gradually build consistency rather than using exercise as a cure.'],
  ['EFT / tapping','Acupoint tapping (EFT) may help some people with anxiety, but evidence is still limited; use it as a complementary wellness practice.'],
  ['Sleep & daily routine','Prioritize regular sleep, hydration and balanced meals as part of a healthy routine.'],
  ['Follow-up screening','Repeat screening according to a clinician’s advice if symptoms, risk factors or abnormal values are present.']
 ];
}
function renderScanReport({id,risk,conf,g,h,c,v,cr,f,score,conditions}){
 const high=risk==='High', moderate=risk==='Moderate';
 const badgeClass=high?'high':moderate?'moderate':'';
 const action=high||moderate
   ? '<strong>Recommended next step: clinician review</strong><p>One or more simulated indicators require confirmation. Please consult a qualified healthcare professional and use validated laboratory testing before making treatment decisions.</p>'
   : '<strong>Recommended next step: wellness support + routine follow-up</strong><p>No major simulated risk flag was produced. The following complementary wellness ideas may support general health; they are not treatments for disease.</p>';
 const wellness=buildWellnessPlan().map(x=>`<div class="wellness-item"><b>${x[0]}</b><p>${x[1]}</p></div>`).join('');
 const condHtml=conditions.map(x=>`<div class="report-condition ${x.level==='Review'?'review':'low'}"><b>${x.name}</b><span>${x.level.toUpperCase()}</span><p>${x.detail}</p></div>`).join('');
 const wellnessSection=(high||moderate)?'':'<div class="report-panel"><h3>Complementary wellness suggestions</h3><p>These are supportive naturopathy-style wellness practices, not disease cures or replacements for medical care.</p><div class="wellness-list">'+wellness+'</div></div>';
 const nextHtml=`<div class="report-next">${action}</div>`;
 return `<div class="report-head"><div><div class="eyebrow">AI-ASSISTED EARLY-RISK SCREENING REPORT</div><h2>Sample ${id}</h2><p>Readable summary of the completed nano-biosensor prototype analysis.</p></div><div><span class="report-badge ${badgeClass}">${risk.toUpperCase()} RISK · ${conf}% CONFIDENCE</span></div></div>
 <div class="report-metrics"><div class="report-metric"><small>GLUCOSE</small><b>${g}</b><span>mg/dL</span></div><div class="report-metric"><small>HEMOGLOBIN</small><b>${h.toFixed(1)}</b><span>g/dL</span></div><div class="report-metric"><small>BLOOD VISCOSITY</small><b>${v.toFixed(1)}</b><span>cP</span></div><div class="report-metric"><small>BLOOD FLOW</small><b>${f.toFixed(1)}</b><span>mL/min</span></div></div>
 <div class="report-grid" style="margin-top:18px"><div class="report-panel"><h3>What the blood sample was screened for</h3><div class="report-conditions">${condHtml}</div></div><div class="report-panel"><h3>What the result means</h3><p><b>Overall screening result:</b> ${risk} risk.</p><p>The prototype combines multiple simulated biomarker readings to produce an early-risk screening profile. It does <b>not</b> diagnose a disease.</p><p><b>Composite screening score:</b> ${score}/10</p>${nextHtml}</div>${wellnessSection}</div>
 <div class="report-disclaimer"><b>Important:</b> IntelliNanoCare is an academic prototype. These values are simulated and must not be used to diagnose, treat, cure or prevent disease. A high/moderate result should be discussed with a clinician and confirmed with validated diagnostic testing. Complementary practices should be used only when appropriate and should not replace conventional medical care.</div>
 <div class="report-source">Wellness information is based on evidence summaries from the U.S. National Center for Complementary and Integrative Health (NCCIH), including yoga, relaxation practices and EFT/acupoint tapping.</div>`;
}
function finishScan(){
  // Keep the scan section selected while completion UI and async callbacks settle.
  scanCompletionLockUntil = Date.now() + 2500;
  console.log('finishScan() started');
  console.trace('SCAN COMPLETION TRACE');
  console.log("CHECK 1: entered finishScan");
 if(!scanRunning)return;scanRunning=false;clearInterval(scanTimer);scanTimer=null;
 document.getElementById('meterBar').style.width='100%';document.getElementById('scanPercent').textContent='100%';document.getElementById('scanStatus').textContent='Scan completed — AI-assisted screening profile is ready.';
 document.getElementById('sensorState').textContent='COMPLETE';document.getElementById('signalState').textContent='COMPLETE';document.getElementById('aiState').textContent='READY';document.getElementById('liveAIState').textContent='Ready';document.getElementById('liveSignalQuality').textContent='Excellent';document.getElementById('scanLiveBadge').textContent='● COMPLETE';document.getElementById('scanBtn').disabled=false;document.getElementById('scanBtn').textContent='↻ Run Another Scan';
 
const avg = scanValues.length
  ? scanValues.reduce((a, b) => a + b, 0) / scanValues.length
  : 100;

const fallbackG =
  Number(document.getElementById('liveGlucose').textContent) || Math.round(avg);
const fallbackH =
  Number(document.getElementById('liveHb').textContent) || 13.8;
const v =
  Number(document.getElementById('liveVisc').textContent) || 3.8;
const f =
  Number(document.getElementById('liveFlow').textContent) || 5.4;


const datasetRecords =
  window.incReferenceDatasetRecords || [];

console.log(
  'Dataset records available for scan:',
  datasetRecords.length
);

const validRecords = datasetRecords.filter(record => {
  const fields = record?.fields || {};
  return (
    Number.isFinite(Number(fields.glucose)) &&
    fields.glucose != null &&
    Number.isFinite(Number(fields.hemoglobin)) &&
    fields.hemoglobin != null &&
    Number.isFinite(Number(fields.cholesterol)) &&
    fields.cholesterol != null &&
    Number.isFinite(Number(fields.crp)) &&
    fields.crp != null
  );
});

const previousReferenceId = localStorage.getItem(
  'incPreviousReferenceId'
);

const availableRecords = validRecords.filter(
  record => String(record.referenceId) !== previousReferenceId
);

const pool = availableRecords.length ? availableRecords : validRecords;

const selectedReference = pool.length
  ? pool[Math.floor(Math.random() * pool.length)]
  : null;

const referenceFields = selectedReference?.fields || {};
// Read dataset values even if column names use different capitalization.
function getDatasetValue(fields, ...names) {
  const key = Object.keys(fields).find(k =>
    names.some(name => k.trim().toLowerCase() === name.toLowerCase())
  );

  if (key === undefined || fields[key] === '' || fields[key] == null) {
    return null;
  }

  const value = Number(fields[key]);
  return Number.isFinite(value) ? value : null;
}

const datasetProcalcitonin = getDatasetValue(
  referenceFields,
  'procalcitonin',
  'procalcitonin (ng/mL)',
  'pct'
);

const datasetLactate = getDatasetValue(
  referenceFields,
  'lactate',
  'lactate (mmol/L)',
  'blood lactate'
);

if (selectedReference) {
  localStorage.setItem(
    'incPreviousReferenceId',
    String(selectedReference.referenceId)
  );
}



function varyReading(base, spread, decimals = 1) {
  const value = Number(base);
  if (!Number.isFinite(value)) return 0;

  const offset = (Math.random() * 2 - 1) * spread;
  return Number((value + offset).toFixed(decimals));
}

// Reference-dataset baseline with simulated variation for demo scans.
// These are not real patient measurements.
const g = varyReading(
  selectedReference ? referenceFields.glucose : fallbackG, 8
);
const h = varyReading(
  selectedReference ? referenceFields.hemoglobin : fallbackH, 0.8
);
const c = varyReading(
  selectedReference ? referenceFields.cholesterol : 172, 12
);
const cr = varyReading(
  selectedReference ? referenceFields.crp : 1.8, 0.6
);


// Calculate the prototype risk score using the same readings
// that will be saved to the latest scan.
let score = 0;

if (g > 110 || g < 70) score += 2;
if (h < 12) score += 1;
if (c > 200) score += 2;
if (v > 4.2) score += 2;
if (cr > 3) score += 2;
if (f < 4.2 || f > 6.5) score += 1;

const risk = score >= 5 ? 'High' : score >= 2 ? 'Moderate' : 'Low';
const conf = risk === 'High' ? 89 : risk === 'Moderate' ? 82 : 94;

 
const id = 'SMP-' + Math.floor(1000 + Math.random() * 8999);
const scanCompletedAt = new Date();

localStorage.setItem('incLatestScanId', id);
localStorage.setItem('incLatestScanTime', scanCompletedAt.toISOString());

const latestScan = {
  sampleId: id,
  scanTime: scanCompletedAt.toISOString(),

  // Link internally; do not display this ID in the UI.
  referenceId:
  selectedReference?.referenceId ??
  selectedReference?.fields?.referenceId ??
  selectedReference?.rowNumber ??
  null,
  // Existing fields now use the selected record when available.
  glucose: referenceFields.glucose ?? g,
  hemoglobin: referenceFields.hemoglobin ?? h,
  cholesterol: referenceFields.cholesterol ?? c,
  viscosity: v,
  crp: referenceFields.crp ?? cr,
  flow: f,

  // Additional fields from the same selected dataset record.
  rbc: referenceFields.rbc ?? null,
  wbc: referenceFields.wbc ?? null,
  platelets: referenceFields.platelets ?? null,
  creatinine: referenceFields.creatinine ?? null,
  alt: referenceFields.alt ?? null,
  ast: referenceFields.ast ?? null,
  ldl: referenceFields.ldl ?? null,
  hdl: referenceFields.hdl ?? null,
  neutrophils: referenceFields.neutrophils ?? null,
  lymphocytes: referenceFields.lymphocytes ?? null,
  procalcitonin: datasetProcalcitonin,
  temperature: referenceFields.temperature ?? null,
  heartRate: referenceFields.heartRate ?? null,
  respiratoryRate: referenceFields.respiratoryRate ?? null,
  systolicBp: referenceFields.systolicBp ?? null, 
  lactate: datasetLactate,triglycerides: referenceFields.triglycerides ?? null,

  datasetType: selectedReference ? 'REFERENCE_DATA' : 'SIMULATED_SCAN'
};

localStorage.setItem('incLatestScan', JSON.stringify(latestScan));
console.log("CHECK 2: scan saved");
console.log('SCAN SAVED:', latestScan.sampleId);


 const conditions=getScreeningDetails(g,h,c,v,cr,f);
 document.getElementById('latestScan').textContent=id;document.getElementById('latestRisk').textContent=Math.max(10,score*10)+'/100';document.getElementById('dashRisk').textContent=risk;document.getElementById('dashViscosity').textContent=v.toFixed(2)+' cP';document.getElementById('dashFlow').textContent=f.toFixed(1)+' mL/min';
 const box = document.getElementById('scanResult');
 if (box) {
   // Render the completed report instead of clearing and hiding it.
   box.innerHTML = renderScanReport({ id, risk, conf, g, h, c, v, cr, f, score, conditions });
   box.classList.remove('hidden');
 }

 // Explicitly keep the user on One-Drop Scan after completion.
 // Do not navigate to Home from this function.
 function keepOneDropScanActive() {
   document.querySelectorAll('.section').forEach(section => {
     section.classList.toggle('active', section.id === 'scan');
   });
   document.querySelectorAll('#nav [data-section]').forEach(button => {
     button.classList.toggle('active', button.dataset.section === 'scan');
   });
 }
 keepOneDropScanActive();
 if (box) {
   box.scrollIntoView({ behavior: 'smooth', block: 'start' });
 }
 setTimeout(keepOneDropScanActive, 100);
 setTimeout(keepOneDropScanActive, 500);
 setTimeout(keepOneDropScanActive, 1500);
 setTimeout(keepOneDropScanActive, 2500);
 const newResult={id,risk,conf,insight:risk==='Low'?'Parameters within prototype range.':'Some patterns require clinical review.',date:new Date().toISOString().slice(0,10),metrics:{g,h,c,v,cr,f},score};results.unshift(newResult);results=results.slice(0,10);localStorage.setItem('incResultsFinal',JSON.stringify(results));newSessionCount++;renderHistory();
 


  
 
// Save completed scan and stay on One Drop Scan.
localStorage.setItem('incLatestScan', JSON.stringify(latestScan));

// Sync in the background; never navigate from this request.
apiPost('/api/analysis', {
  sampleId: latestScan.sampleId,
  scanTime: latestScan.scanTime,
  referenceId: latestScan.referenceId,
  glucose: latestScan.glucose,
  hemoglobin: latestScan.hemoglobin,
  cholesterol: latestScan.cholesterol,
  viscosity: latestScan.viscosity,
  crp: latestScan.crp,
  flow: latestScan.flow,
  datasetType: latestScan.datasetType
})
  .then(() => syncBackendResults())
  .catch(error => {
    console.error('Analysis backend sync failed:', error);
  });
}

function downloadScanPDF(){
  const latest = results[0];

  if(!latest){
    alert('Complete a scan first.');
    return;
  }

  if(!window.jspdf || !window.jspdf.jsPDF){
    window.print();
    return;
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({
    unit: 'mm',
    format: 'a4'
  });

  const met = latest.metrics || {};
  const g = Number(met.g || 0);
  const h = Number(met.h || 0);
  const c = Number(met.c || 0);
  const v = Number(met.v || 0);
  const cr = Number(met.cr || 0);
  const f = Number(met.f || 0);

  let y = 18;
  const left = 18;
  const pageWidth = 210;
  const contentWidth = 174;

  function addText(text, size=10, bold=false, gap=6){
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);

    const lines = doc.splitTextToSize(String(text), contentWidth);

    if(y + lines.length * 5 > 280){
      doc.addPage();
      y = 18;
    }

    doc.text(lines, left, y);
    y += lines.length * 5 + gap;
  }

  function addLine(){
    doc.setDrawColor(210, 225, 228);
    doc.line(left, y, pageWidth-left, y);
    y += 7;
  }

  /* ---------- HEADER ---------- */

  addText('INTELLINANOCARE', 20, true, 3);
  addText('Comprehensive AI Health Risk Screening Report', 12, false, 8);

  addText(
    `Sample ID: ${latest.id}`,
    10,
    false,
    2
  );

  addText(
    `Generated: ${new Date().toLocaleString()}`,
    10,
    false,
    8
  );

  addLine();

  /* ---------- OVERALL RISK PROFILE ---------- */

  addText('OVERALL RISK PROFILE', 14, true, 7);

  addText(`Overall Risk: ${latest.risk}`, 11, true, 3);
  addText(`Risk Score: ${Math.max(10, latest.score * 10)}%`, 10, false, 3);
  addText('Parameters Analyzed: 12', 10, false, 3);
  addText(`Blood Viscosity: ${v.toFixed(1)} cP`, 10, false, 3);
  addText(`Blood Flow: ${f.toFixed(1)} mL/min`, 10, false, 8);

  addLine();

  /* ---------- RISK CATEGORIES ---------- */

  addText('RISK CATEGORIES', 14, true, 7);

  const categories = [
    ['Diabetes', g > 110 ? 55 : 35],
    ['Cardiovascular', (c > 200 || v > 4.2) ? 60 : 42],
    ['Anemia', h < 12 ? 55 : 20],
    ['Infection', 25],
    ['Inflammation', cr > 3 ? 58 : 38],
    ['Metabolic', g > 110 ? 60 : 48],
    ['Kidney-Related', 22],
    ['Liver-Related', 18]
  ];

  categories.forEach(([name, risk]) => {
    addText(`${name}: ${risk}%`, 10, false, 3);
  });

  y += 3;
  addLine();

  /* ---------- BIOMARKER SUMMARY ---------- */

  addText('BIOMARKER SUMMARY', 14, true, 7);

  addText(`Glucose: ${g} mg/dL`, 10, false, 3);
  addText(`Hemoglobin: ${h.toFixed(1)} g/dL`, 10, false, 3);
  addText(`Cholesterol: ${c} mg/dL`, 10, false, 3);
  addText(`CRP: ${cr} mg/L`, 10, false, 3);
  addText(`Blood Viscosity: ${v.toFixed(1)} cP`, 10, false, 3);
  addText(`Blood Flow: ${f.toFixed(1)} mL/min`, 10, false, 8);

  addLine();

  /* ---------- RECOMMENDED CARE ---------- */

  addText('RECOMMENDED CARE & LIFESTYLE GUIDANCE', 14, true, 7);

  addText(
    'Balanced Nutrition',
    11,
    true,
    2
  );
  addText(
    'Prefer vegetables, fruits, whole grains, legumes and appropriate protein. Limit excessive processed foods and added sugars.',
    9,
    false,
    5
  );

  addText(
    'Hydration',
    11,
    true,
    2
  );
  addText(
    'Maintain adequate hydration unless a healthcare professional has advised fluid restriction.',
    9,
    false,
    5
  );

  addText(
    'Regular Physical Activity',
    11,
    true,
    2
  );
  addText(
    'Include suitable regular physical activity and reduce prolonged sitting.',
    9,
    false,
    5
  );

  addText(
    'Healthy Sleep',
    11,
    true,
    2
  );
  addText(
    'Maintain a consistent sleep schedule and aim for adequate, good-quality sleep.',
    9,
    false,
    5
  );

  addText(
    'Stress Management',
    11,
    true,
    2
  );
  addText(
    'Consider breathing exercises, meditation, gentle exercise or other healthy stress-management practices.',
    9,
    false,
    5
  );

  addText(
    'Clinical Confirmation',
    11,
    true,
    2
  );
  addText(
    'Discuss concerning screening results with a qualified healthcare professional and consider appropriate laboratory confirmation.',
    9,
    false,
    8
  );

  addLine();

  /* ---------- INTERPRETATION ---------- */

  addText('SCREENING INTERPRETATION', 14, true, 7);

  if(latest.risk === 'Low'){
    addText(
      'The prototype screening profile did not identify a major simulated risk flag. Continue routine health monitoring and follow appropriate clinical guidance.',
      9,
      false,
      7
    );
  }else{
    addText(
      `The prototype identified a ${latest.risk.toLowerCase()} simulated risk pattern. This result should be reviewed by a qualified healthcare professional and confirmed using validated clinical testing.`,
      9,
      false,
      7
    );
  }

  addLine();

  /* ---------- DISCLAIMER ---------- */

  addText('PROTOTYPE & MEDICAL DISCLAIMER', 13, true, 6);

  addText(
    'INTELLINANOCARE is a prototype demonstration platform. Nano-biosensor readings and AI-generated risk scores may be simulated and are not medical diagnoses.',
    9,
    false,
    5
  );

  addText(
    'Guidance is general wellness information and does not replace professional medical advice, diagnosis or treatment.',
    9,
    false,
    5
  );

  addText(
    'High or moderate screening results should be discussed with a qualified healthcare professional and confirmed with appropriate laboratory or diagnostic testing.',
    9,
    false,
    5
  );

  doc.save(`IntelliNanoCare_${latest.id}_Report.pdf`);
}

function runScan() {
  if (scanRunning) return;

  const video = document.getElementById('scanVideo');
  const scanBtn = document.getElementById('scanBtn');

  if (!video || !scanBtn) {
    console.error('Scan video or button not found.');
    return;
  }

  scanRunning = true;
  scanStartedAt = Date.now();

  clearInterval(scanTimer);
  scanTimer = null;

  document.getElementById('scanResult').classList.add('hidden');
  document.getElementById('scanReadyVisual').style.display = 'none';
  document.getElementById('scanVideoWrap').classList.add('active');

  const badge = document.getElementById('scanLiveBadge');
  badge.textContent = '● LIVE SCAN';
  badge.classList.add('live');

  document.getElementById('sensorState').textContent = 'SAMPLING';
  document.getElementById('signalState').textContent = 'ACQUIRING';
  document.getElementById('aiState').textContent = 'WAITING';
  document.getElementById('liveSampleState').textContent = 'Detected';

  scanBtn.disabled = true;
  scanBtn.textContent = 'Scanning…';

  document.getElementById('meterBar').style.width = '0%';
  document.getElementById('scanPercent').textContent = '0%';
  document.getElementById('scanVideoTime').textContent = '00:00';

  let completed = false;

  function completeOnce() {
    if (completed || !scanRunning) return;

    completed = true;
    clearInterval(scanTimer);
    scanTimer = null;

    video.onended = null;
    video.onerror = null;

    finishScan();
  }

  video.onended = completeOnce;

  video.onerror = function () {
    // A missing video must not cancel the simulated scan or prevent its report.
    console.warn('Scan video unavailable; continuing with the timed simulated scan.', video.error);
    document.getElementById('scanVideoWrap').classList.remove('active');
    document.getElementById('scanReadyVisual').style.display = 'flex';
    document.getElementById('scanStatus').textContent =
      'Video unavailable — continuing simulated scan.';
    video.onended = null;
    video.onerror = null;
  };

  updateScanReading();

 
scanTimer = setInterval(function () {
  if (!scanRunning) {
    clearInterval(scanTimer);
    scanTimer = null;
    return;
  }

  const elapsed = Date.now() - scanStartedAt;
  const duration = video.duration;

  const percent =
    Number.isFinite(duration) && duration > 0
      ? Math.min(99, (video.currentTime / duration) * 100)
      : Math.min(99, (elapsed / 30000) * 100);

  document.getElementById('meterBar').style.width = percent + '%';
  document.getElementById('scanPercent').textContent =
    Math.round(percent) + '%';

  const messageIndex = Math.min(
    6,
    Math.floor((percent / 100) * 7)
  );

  document.getElementById('scanStatus').textContent =
    scanMessages[messageIndex];

  setPipeline(percent);

  const seconds = Math.floor(video.currentTime || 0);

  document.getElementById('scanVideoTime').textContent =
    String(Math.floor(seconds / 60)).padStart(2, '0') +
    ':' +
    String(seconds % 60).padStart(2, '0');

  updateScanReading();

  // Complete the scan when the video ends or the 30-second
  // fallback duration is reached.
  const videoEnded =
    Number.isFinite(duration) &&
    duration > 0 &&
    video.ended;

  // Always keep a time-based completion fallback, including when a video
  // has metadata but playback fails or never advances.
  const fallbackEnded = elapsed >= 30000;

  if (videoEnded || fallbackEnded) {
  completeOnce();
}
}, 3000);


  video.pause();
  video.currentTime = 0;

  const playPromise = video.play();

  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(function (error) {
      // Continue the simulated workflow even if autoplay/video playback fails.
      console.warn('Video playback unavailable; continuing simulated scan.', error);
      video.onended = null;
      video.onerror = null;
      document.getElementById('scanVideoWrap').classList.remove('active');
      document.getElementById('scanReadyVisual').style.display = 'flex';
      document.getElementById('scanStatus').textContent =
        'Video unavailable — continuing simulated scan.';
    });
  }
}

document.getElementById('scanBtn').addEventListener('click', function (event) {
  event.preventDefault();
  runScan();
});
drawScanGraph();


/* ---------- AI ANALYSIS ---------- */

function generateSymptomsFromReadings(scan) {
  if (!scan) return '';

  const observations = new Set();

  const getNumber = value =>
    value !== '' && value != null && Number.isFinite(Number(value))
      ? Number(value)
      : null;

  const glucose = getNumber(scan.glucose);
  const hemoglobin = getNumber(scan.hemoglobin);
  const cholesterol = getNumber(scan.cholesterol);
  const crp = getNumber(scan.crp);

  if (glucose !== null && (glucose > 110 || glucose < 70)) {
    observations.add('Fatigue');
  }

  if (hemoglobin !== null && hemoglobin < 12) {
    observations.add('Weakness');
    observations.add('Fatigue');
  }

  if (cholesterol !== null && cholesterol > 200) {
    observations.add('High Cholesterol');
  }

  if (crp !== null && crp > 3) {
    observations.add('Inflammation');
  }

  return [...observations].join('\n');
}
async function loadLatestScanIntoAI() {
  const latestScan = JSON.parse(
    localStorage.getItem('incLatestScan') || 'null'
  );
  const symptomsBox = document.getElementById('symptoms');

if (symptomsBox) {
    symptomsBox.value = generateSymptomsFromReadings(latestScan);
}

  const sampleId = document.getElementById('sampleId');
  const collectionTime = document.getElementById('collectionTime');

  if (sampleId) sampleId.value = latestScan?.sampleId || '';

  if (collectionTime) {
    collectionTime.value = latestScan?.scanTime
      ? new Date(latestScan.scanTime).toLocaleString('en-IN')
      : '';
  }

  // Read the completed scan only, so values cannot accidentally
  // come from an older reference record.
  const getValue = key => latestScan?.[key] ?? '';

  const fields = {
    glucose: getValue('glucose'),
    hb: getValue('hemoglobin'),
    chol: getValue('cholesterol'),
    visc: getValue('viscosity'),
    crp: getValue('crp'),
    flow: getValue('flow'),

    spo2: getValue('spo2'),
    ph: getValue('ph'),
    rbc: getValue('rbc'),
    wbc: getValue('wbc'),
    platelets: getValue('platelets'),
    creatinine: getValue('creatinine'),
    alt: getValue('alt'),
    ast: getValue('ast'),
    ldl: getValue('ldl'),
    hdl: getValue('hdl'),
    neutrophils: getValue('neutrophils'),
    lymphocytes: getValue('lymphocytes'),
    procalcitonin: getValue('procalcitonin'),
    temperature: getValue('temperature'),
    heartRate: getValue('heartRate'),
   symptoms: generateSymptomsFromReadings(latestScan)
  };

  Object.entries(fields).forEach(([id, value]) => {
    const field = document.getElementById(id);
    if (field) {
      field.value = value == null ? '' : value;
    }
  });

  const sourceNote = document.getElementById('telemetrySourceNote');
  if (sourceNote) {
    sourceNote.textContent = latestScan
      ? 'Values loaded from the latest scan record. Unavailable dataset measurements remain blank.'
      : 'Complete a scan to load available values.';
  }
  // Fill missing values from the Monitoring section
const monitoringFallbacks = {
  spo2: 'mSpo2',
  temperature: 'mTemp',
  heartRate: 'mHeart',
  ph: 'mPh'
};

Object.entries(monitoringFallbacks).forEach(([targetId, sourceId]) => {
  const target = document.getElementById(targetId);
  const source = document.getElementById(sourceId);

  if (!target || !source || target.value !== '') return;

  const rawValue =
    'value' in source && source.value !== ''
      ? source.value
      : source.textContent;

  const match = String(rawValue).match(/-?\d+(?:\.\d+)?/);

  if (match) {
    target.value = match[0];
  }
});
}

function syncMonitoringToAI() {
  const monitoringPh = document.getElementById('mPh');
  const analysisPh = document.getElementById('ph');

  if (!monitoringPh || !analysisPh) return;

  const livePh = parseFloat(monitoringPh.textContent);

  if (Number.isFinite(livePh)) {
    analysisPh.value = livePh.toFixed(2);
  }
}

// Sync immediately and whenever the Monitoring reading changes
const phObserver = new MutationObserver(syncMonitoringToAI);

const monitoringPh = document.getElementById('mPh');

if (monitoringPh) {
  phObserver.observe(monitoringPh, {
    childList: true,
    characterData: true,
    subtree: true
  });
}

syncMonitoringToAI();

async function analyze(){

const age = Number(document.getElementById('age').value);
const gender = document.getElementById('gender').value;

if(!age || age < 1 || age > 120){
  alert('Please enter the patient age.');
  document.getElementById('age').focus();
  return;
}

if(!gender){
  alert('Please select the patient gender.');
  document.getElementById('gender').focus();
  return;
}
  const latestScan = JSON.parse(
    localStorage.getItem('incLatestScan') || 'null'
  );

  if(!latestScan){
    alert('Please complete a One-Drop Scan first.');
    return;
  }

  const g = Number(latestScan.glucose);
  const h = Number(latestScan.hemoglobin);
  const c = Number(latestScan.cholesterol);
  const v = Number(latestScan.viscosity);
  const cr = Number(latestScan.crp);
  const f = Number(latestScan.flow);
  
  // Prepare available scan fields for follow-up recommendations.
  // Missing measurements remain missing; no random values are added.
  
const recommendationData = {
  glucose: latestScan.glucose,
  hemoglobin: latestScan.hemoglobin,
  cholesterol: latestScan.cholesterol,
  viscosity: latestScan.viscosity,
  crp: latestScan.crp,
  flow: latestScan.flow,
  hba1c_percent: latestScan.hba1c_percent ?? null,
  total_cholesterol_mg_dl: latestScan.cholesterol ?? null,
  hdl_mg_dl: latestScan.hdl ?? null,
  ldl_mg_dl: latestScan.ldl ?? null,
  triglycerides_mg_dl: latestScan.triglycerides ?? null,
  creatinine_mg_dl: latestScan.creatinine ?? null,
  alt_u_l: latestScan.alt ?? null,
  ast_u_l: latestScan.ast ?? null,
  wbc: latestScan.wbc ?? null,
  platelets: latestScan.platelets ?? null
};

  const additionalTests =
    getAdditionalTestRecommendations(recommendationData);

  const additionalTestsList =
    document.getElementById('additionalTestsList');

  if (additionalTestsList) {
    additionalTestsList.innerHTML = additionalTests.map(test => `
      <article class="condition low" style="margin-top:12px;">
        <h4>${test.name}</h4>
        <p><strong>Reason:</strong> ${test.reason}</p>
        <p><strong>How the test is done:</strong> ${test.method}</p>
      </article>
    `).join('');
  }


  document.getElementById('glucose').value = g;
  document.getElementById('hb').value = h;
  document.getElementById('chol').value = c;
  document.getElementById('visc').value = v;
  document.getElementById('crp').value = cr;
  document.getElementById('flow').value = f;

  // AI risk calculation using the scanned readings
  let score = 0;

  if(g > 110 || g < 70) score += 2;
  if(h < 12) score++;
  if(c > 200) score += 2;
  if(v > 4.2) score += 2;
  if(cr > 3) score += 2;
  if(f < 4.2 || f > 6.5) score++;

  const risk =
    score >= 5 ? 'High' :
    score >= 2 ? 'Moderate' :
    'Low';

  const conf =
    risk === 'High' ? 89 :
    risk === 'Moderate' ? 82 :
    94;

  document.getElementById('analysisOutput').innerHTML = `
    <div class="analysis-card">

      <div class="eyebrow">AI SCREENING SUMMARY</div>

      <div class="analysis-summary">

        <div class="summary-box">
          <small>Overall Risk</small>
          <b>${risk}</b>
        </div>

        <div class="summary-box">
          <small>Composite Score</small>
          <b>${score}/10</b>
        </div>

        <div class="summary-box">
          <small>Confidence</small>
          <b>${conf}%</b>
        </div>

        <div class="summary-box">
          <small>Status</small>
          <b style="color:#1b9b72">COMPLETE</b>
        </div>

      </div>

      <div class="condition-grid">

        <div class="condition ${g>110?'medium':'low'}">
          <b>Metabolic screening</b>
          <p>Glucose ${g} mg/dL · ${g>110?'Review':'Within prototype range'}</p>
        </div>

        <div class="condition ${c>200||v>4.2?'medium':'low'}">
          <b>Cardiovascular screening</b>
          <p>Cholesterol ${c} mg/dL · Viscosity ${v} cP</p>
        </div>

        <div class="condition ${cr>3?'high':'low'}">
          <b>Inflammation screening</b>
          <p>CRP ${cr} mg/L</p>
        </div>

        <div class="condition ${f<4.2||f>6.5?'medium':'low'}">
          <b>Blood-flow screening</b>
          <p>
            Flow ${f} mL/min ·
            ${f<4.2||f>6.5?'Review':'Stable'}
          </p>
        </div>

      </div>

      <p>
        <b>Clinical-support message:</b>
        ${
          risk === 'Low'
          ? 'No major simulated risk flag was produced. Continue routine screening according to clinical protocol.'
          : 'Some simulated indicators were flagged. Confirm with validated clinical tests and clinician review.'
        }
      </p>

      <small>
        SCANNED RESULT USED — SIMULATED PROTOTYPE — NOT A MEDICAL DIAGNOSIS
      </small>

    </div>
  `;


  document.getElementById('latestRisk').textContent =
    Math.max(10,score*10) + '/100';

  document.getElementById('overallRisk').textContent = risk;

  document.getElementById('overallRiskBar').style.width =
    Math.max(10,score*10) + '%';

  document.getElementById('riskAdvice').textContent =
    risk === 'Low'
    ? 'Routine monitoring is suggested for this prototype profile.'
    : 'Flagged parameters should be reviewed with validated clinical testing.';
}

function syncReportedSymptoms() {
    const target = document.getElementById('symptoms');
    if (!target) return;

    // Look for the symptom text entered elsewhere in the page.
    const sourceIds = [
        'reportedSymptoms',
        'patientSymptoms',
        'symptomInput',
        'symptomsInput',
        'scanSymptoms'
    ];

    let value = '';

    for (const id of sourceIds) {
        const source = document.getElementById(id);

        if (source && source !== target && source.value?.trim()) {
            value = source.value.trim();
            break;
        }
    }

    // If no input field was found, try previously saved patient data.
    if (!value) {
        for (const key of [
            'incLatestScan',
            'incResultsFinal',
            'patientData'
        ]) {
            try {
                const saved = JSON.parse(localStorage.getItem(key) || 'null');
                const record = Array.isArray(saved) ? saved[0] : saved;

                const symptoms = record?.reportedSymptoms ??
                    record?.symptoms ??
                    record?.patientSymptoms;

                if (Array.isArray(symptoms)) {
                    value = symptoms.join(', ');
                } else if (typeof symptoms === 'string') {
                    value = symptoms.trim();
                }

                if (value) break;
            } catch (error) {
                console.warn('Unable to read saved symptom data:', error);
            }
        }
    }

    target.value = value || '';
}

// Populate symptoms when the page loads.
syncReportedSymptoms();

// Refresh the symptoms before AI analysis runs.
document.getElementById('analysisBtn')?.addEventListener(
    'click',
    syncReportedSymptoms,
    true
);

document.getElementById('analysisBtn')
  .addEventListener('click', analyze);

function getAdditionalTestRecommendations(data) {
  const tests = [];

  const hasValue = value =>
    value !== null &&
    value !== undefined &&
    value !== "" &&
    Number.isFinite(Number(value));

  // HbA1c
  if (!hasValue(data.hba1c_percent)) {
    tests.push({
      name: "HbA1c Test",
      reason: "Longer-term blood glucose control has not been provided.",
      method: "A blood sample is analysed to estimate average blood glucose over approximately 2–3 months."
    });
  }

  // Lipid profile
  
if (
  !hasValue(data.total_cholesterol_mg_dl) ||
  !hasValue(data.hdl_mg_dl) ||
  !hasValue(data.ldl_mg_dl) ||
  !hasValue(data.triglycerides_mg_dl)
) {
  tests.push({
    name: "Complete Lipid Profile",
    reason: "One or more lipid measurements are unavailable.",
    method: "A blood sample is tested for total cholesterol, HDL, LDL and triglycerides."
  });
}

  // Kidney function
  if (!hasValue(data.creatinine_mg_dl)) {
    tests.push({
      name: "Kidney Function Test",
      reason: "A creatinine result is not available in the supplied data.",
      method: "A blood test measures creatinine; a clinician may also assess eGFR and urine albumin."
    });
  }

  // Liver function
  if (
    !hasValue(data.alt_u_l) ||
    !hasValue(data.ast_u_l)
  ) {
    tests.push({
      name: "Liver Function Tests",
      reason: "One or more liver enzyme results are unavailable.",
      method: "A blood sample is tested for ALT, AST and other relevant liver markers."
    });
  }

  // Blood-cell measurements
  if (
    !hasValue(data.wbc) ||
    !hasValue(data.platelets) ||
    !hasValue(data.hemoglobin)
  ) {
    tests.push({
      name: "Complete Blood Count (CBC)",
      reason: "One or more blood-cell measurements are unavailable.",
      method: "A blood sample is analysed for red cells, white cells, haemoglobin and platelets."
    });
  }

  if (tests.length === 0) {
    tests.push({
      name: "Clinician Review",
      reason: "The basic fields checked by this prototype are available.",
      method: "A clinician should decide whether further testing is appropriate based on symptoms, medical history and validated results."
    });
  }

  return tests;
}

async function loadReferenceDataset() {
  try {
    const response = await fetch(
      'http://127.0.0.1:5000/api/reference-dataset'
    );

    if (!response.ok) {
      throw new Error('HTTP ' + response.status);
    }

    
const payload = await response.json();

const records = Array.isArray(payload)
  ? payload
  : (payload.records || payload.data || [payload]);

console.log('Total records received:', records.length);
console.log(
  'Dataset data types:',
  [...new Set(records.map(record => record?.data_type))]
);

const validRecords = records.filter(record =>
  record &&
  record.data_type === 'REFERENCE_DATA_NOT_PATIENT_RESULTS'
);

console.log('Valid reference records:', validRecords.length);

if (!validRecords.length) {
  throw new Error('No valid reference records found.');
}


    const mappedRecords = validRecords.map(record => ({
      referenceId: record.reference_id ?? null,
      datasetType: 'REFERENCE_DATA_NOT_PATIENT_RESULTS',
      fields: {
        age: record.age ?? null,
        gender: record.gender_code ?? null,
        glucose: record.glucose_mg_dl ?? null,
        hemoglobin: record.hemoglobin ?? null,
        hba1c_percent: record.hba1c_percent ?? null,
        cholesterol: record.total_cholesterol_mg_dl ?? null,
        crp: record.hs_crp_mg_l ?? null,
        hdl: record.hdl_mg_dl ?? null,
        ldl: record.ldl_mg_dl ?? null,
        rbc: record.rbc ?? null,
        wbc: record.wbc ?? null,
        platelets: record.platelets ?? null,
        creatinine: record.creatinine_mg_dl ?? null,
        alt: record.alt_u_l ?? null,
        ast: record.ast_u_l ?? null,
        neutrophils: record.neutrophils_percent ?? null,
        lymphocytes: record.lymphocytes_percent ?? null,
        procalcitonin: null,
        temperature: null,
        heartRate: null,
        respiratoryRate: null,
        systolicBp: null,
        lactate: null,
        reportedSymptoms: null,
        triglycerides: record.triglycerides_mg_dl ?? null,
      }
    }));

    // Save all records for different demo scans.
    // Remove the old large dataset from browser storage.
localStorage.removeItem('incReferenceDatasetRecords');

// Keep all 11,933 records in memory instead.
window.incReferenceDatasetRecords = mappedRecords;

// Store only one small reference record in localStorage.
localStorage.setItem(
    'incPublicReferenceRecord',
    JSON.stringify(mappedRecords[0])
);

console.log(
    'Reference dataset loaded successfully:',
    window.incReferenceDatasetRecords.length,
    'records'
);

    // Keep the full dataset in memory, not localStorage.
window.incReferenceDatasetRecords = mappedRecords;

// Store only one small reference record for compatibility.
localStorage.setItem(
  'incPublicReferenceRecord',
  JSON.stringify(mappedRecords[0])
);

    console.log(
      `Loaded ${mappedRecords.length} public reference records.`
    );
  } catch (error) {
    console.error('Reference dataset loading failed:', error);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', loadReferenceDataset);
} else {
  loadReferenceDataset();
}
/* ---------- DASHBOARD ---------- */

const alerts=[
  ['Warning','NB-03 calibration cycle — readings paused.','2 min ago'],
  ['Critical','NB-06 battery critical (22%). Device offline.','8 min ago'],
  ['Info','Firmware rollout completed on 6 of 8 sensors.','1 hr ago'],
  ['Critical','Sample SMP-0861 flagged for clinician review.','2 hrs ago']
];

document.getElementById('alertList').innerHTML=
  alerts.map(a=>
    `<div class="alert-item ${a[0].toLowerCase()}">
      <b>${a[0]}</b>
      <div>${a[1]}<small>${a[2]}</small></div>
    </div>`
  ).join('');

document.getElementById('monitorAlerts').innerHTML=
  alerts.concat([
    ['Info','Nightly model retraining finished. AUC 0.946.','Today']
  ]).map(a=>
    `<div class="monitor-alert">
      <b>${a[0]}</b> — ${a[1]}<small> · ${a[2]}</small>
    </div>`
  ).join('');

let dashTimer=null;

let dashboardHoverIndex=-1;

const dashboardTrendData={
  glucose:[96,98,102,100,108,105,98],
  crp:[2.1,2.0,3.2,2.8,4.1,3.6,3.4],
  hb:[13.7,13.8,14.0,13.9,14.2,14.1,14.1],
  labels:['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
};
function drawTrend(){

  const c=document.getElementById('trendChart');

  if(!c ||
     !document.getElementById('dashboard').classList.contains('active')){
    return;
  }

  const r=c.getBoundingClientRect();
  const d=window.devicePixelRatio||1;

  const cssW=Math.max(320,r.width);
  const cssH=260;

  c.width=cssW*d;
  c.height=cssH*d;

  const x=c.getContext('2d');

  x.clearRect(0,0,c.width,c.height);

  const w=cssW*d;
  const h=cssH*d;

  const left=55*d;
  const right=20*d;
  const top=25*d;
  const bottom=40*d;

  const chartW=w-left-right;
  const chartH=h-top-bottom;


  /* =========================
     GRID
  ========================= */

  x.strokeStyle='#dfeaec';
  x.lineWidth=1*d;

  for(let i=0;i<5;i++){

    const y=top+i*(chartH/4);

    x.beginPath();
    x.moveTo(left,y);
    x.lineTo(w-right,y);
    x.stroke();

  }


  /* =========================
     Y AXIS
  ========================= */

  x.fillStyle='#55727d';
  x.font=`${11*d}px Arial`;
  x.textAlign='right';

  [120,90,60,30,0].forEach((value,i)=>{

    const y=top+i*(chartH/4)+4*d;

    x.fillText(
      value,
      left-8*d,
      y
    );

  });


  const glucose=dashboardTrendData.glucose;
  const crp=dashboardTrendData.crp;
  const hb=dashboardTrendData.hb;


  function px(i){

    return left+
      i*(chartW/(glucose.length-1));

  }


  function py(value){

    return top+
      (1-value/120)*chartH;

  }


  /* =========================
     GLUCOSE AREA
  ========================= */

  x.beginPath();

  x.moveTo(
    px(0),
    h-bottom
  );

  glucose.forEach((value,i)=>{

    const xx=px(i);
    const yy=py(value);

    if(i===0){

      x.lineTo(xx,yy);

    }else{

      const previousX=px(i-1);
      const previousY=py(glucose[i-1]);

      const controlX=
        (previousX+xx)/2;

      x.bezierCurveTo(
        controlX,
        previousY,
        controlX,
        yy,
        xx,
        yy
      );

    }

  });

  x.lineTo(
    px(glucose.length-1),
    h-bottom
  );

  x.closePath();

  const gradient=x.createLinearGradient(
    0,
    top,
    0,
    h-bottom
  );

  gradient.addColorStop(
    0,
    'rgba(7,142,173,0.30)'
  );

  gradient.addColorStop(
    1,
    'rgba(7,142,173,0.03)'
  );

  x.fillStyle=gradient;
  x.fill();


  /* =========================
     SMOOTH LINE FUNCTION
  ========================= */

  function drawLine(values,color){

    x.beginPath();

    values.forEach((value,i)=>{

      const xx=px(i);

      const yy=py(value);

      if(i===0){

        x.moveTo(xx,yy);

      }else{

        const previousX=px(i-1);
        const previousY=py(values[i-1]);

        const controlX=
          (previousX+xx)/2;

        x.bezierCurveTo(
          controlX,
          previousY,
          controlX,
          yy,
          xx,
          yy
        );

      }

    });

    x.strokeStyle=color;
    x.lineWidth=3*d;
    x.lineCap='round';
    x.lineJoin='round';

    x.stroke();

  }


  /* BLUE */

  drawLine(
    glucose,
    '#078e9d'
  );


  /* RED */

  drawLine(
    crp.map(v=>v*12),
    '#ff3b30'
  );


  /* GREEN */

  drawLine(
    hb.map(v=>v*7.5),
    '#00a889'
  );


  /* =========================
     CURRENT POINTS
  ========================= */

  function point(values,color){

    const i=values.length-1;

    x.beginPath();

    x.arc(
      px(i),
      py(values[i]),
      4*d,
      0,
      Math.PI*2
    );

    x.fillStyle=color;

    x.fill();

  }


  point(
    glucose,
    '#078e9d'
  );

  point(
    crp.map(v=>v*12),
    '#ff3b30'
  );

  point(
    hb.map(v=>v*7.5),
    '#00a889'
  );


  /* =========================
     X AXIS
  ========================= */

  x.fillStyle='#55727d';
  x.font=`${11*d}px Arial`;
  x.textAlign='center';

  dashboardTrendData.labels.forEach((label,i)=>{

    x.fillText(
      label,
      px(i),
      h-12*d
    );

  });


  /* =========================
     HOVER VERTICAL LINE
  ========================= */

  if(
    dashboardHoverIndex>=0 &&
    dashboardHoverIndex<glucose.length
  ){

    const i=dashboardHoverIndex;

    x.strokeStyle='#b9cdd2';
    x.lineWidth=1*d;

    x.beginPath();

    x.moveTo(
      px(i),
      top
    );

    x.lineTo(
      px(i),
      h-bottom
    );

    x.stroke();

  }

}
const trendCanvas=document.getElementById('trendChart');

let trendTooltip=document.getElementById('trendTooltip');

if(!trendTooltip){

  trendTooltip=document.createElement('div');

  trendTooltip.id='trendTooltip';

  trendTooltip.style.position='absolute';
  trendTooltip.style.display='none';
  trendTooltip.style.background='#ffffff';
  trendTooltip.style.border='1px solid #d8e7ea';
  trendTooltip.style.borderRadius='10px';
  trendTooltip.style.padding='10px 12px';
  trendTooltip.style.boxShadow='0 8px 25px rgba(20,60,70,.15)';
  trendTooltip.style.fontSize='12px';
  trendTooltip.style.lineHeight='1.7';
  trendTooltip.style.zIndex='50';
  trendTooltip.style.pointerEvents='none';
  trendTooltip.style.minWidth='165px';

  trendCanvas.parentElement.style.position='relative';

  trendCanvas.parentElement.appendChild(
    trendTooltip
  );

}


trendCanvas.addEventListener(
  'mousemove',
  function(e){

    const rect=trendCanvas.getBoundingClientRect();

    const mouseX=e.clientX-rect.left;

    const left=55;

    const right=rect.width-20;

    if(
      mouseX<left ||
      mouseX>right
    ){

      dashboardHoverIndex=-1;

      trendTooltip.style.display='none';

      drawTrend();

      return;

    }


    const ratio=
      (mouseX-left)/
      (right-left);


    dashboardHoverIndex=Math.round(
      ratio*
      (dashboardTrendData.glucose.length-1)
    );


    const i=dashboardHoverIndex;


    /* =========================
       SHOW LEGEND
    ========================= */

    const glucose=
      dashboardTrendData.glucose[i];

    const crp=
      dashboardTrendData.crp[i];

    const hb=
      dashboardTrendData.hb[i];


    trendTooltip.innerHTML=`

      <div style="
        font-weight:700;
        color:#183d48;
        margin-bottom:5px;
      ">
        Reading ${i+1}
      </div>

      <div>
        <span style="
          display:inline-block;
          width:9px;
          height:9px;
          background:#078e9d;
          border-radius:2px;
          margin-right:6px;
        "></span>

        Glucose (mg/dL)
        <b style="float:right;margin-left:15px;">
          ${glucose}
        </b>
      </div>

      <div>
        <span style="
          display:inline-block;
          width:9px;
          height:9px;
          background:#ff3b30;
          border-radius:2px;
          margin-right:6px;
        "></span>

        CRP (mg/L)
        <b style="float:right;margin-left:15px;">
          ${crp.toFixed(1)}
        </b>
      </div>

      <div>
        <span style="
          display:inline-block;
          width:9px;
          height:9px;
          background:#00a889;
          border-radius:2px;
          margin-right:6px;
        "></span>

        Hemoglobin (g/dL)
        <b style="float:right;margin-left:15px;">
          ${hb.toFixed(1)}
        </b>
      </div>

    `;


    /* Position tooltip near cursor */

    let tooltipLeft=
      mouseX+15;

    if(
      tooltipLeft+
      trendTooltip.offsetWidth >
      rect.width
    ){

      tooltipLeft=
        mouseX-
        trendTooltip.offsetWidth-
        15;

    }


    trendTooltip.style.left=
      tooltipLeft+'px';

    trendTooltip.style.top=
      '35px';

    trendTooltip.style.display=
      'block';


    drawTrend();

  }
);


trendCanvas.addEventListener(
  'mouseleave',
  function(){

    dashboardHoverIndex=-1;

    trendTooltip.style.display='none';

    drawTrend();

  }
);
function drawBars(){

  const c=document.getElementById('sampleChart');

  if(!c || !document.getElementById('dashboard').classList.contains('active'))
    return;

  const r=c.getBoundingClientRect();
  const d=window.devicePixelRatio||1;

  const w=Math.max(300,r.width);
  const h=260;

  c.width=w*d;
  c.height=h*d;

  c.style.height=h+'px';

  const x=c.getContext('2d');

  x.setTransform(d,0,0,d,0,0);
  x.clearRect(0,0,w,h);

  /* ---------- DATA ---------- */

  const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

  // Samples processed
  const processed=[42,51,47,63,58,34,29];

  // AI flagged samples
  const flagged=[4,7,3,9,5,2,1];

  /* ---------- GRAPH AREA ---------- */

  const left=42;
  const right=12;
  const top=18;
  const bottom=48;

  const graphW=w-left-right;
  const graphH=h-top-bottom;

  const maxValue=80;

  /* ---------- GRID + Y AXIS ---------- */

  x.font='12px Arial';
  x.textAlign='right';
  x.textBaseline='middle';

  for(let i=0;i<=4;i++){

    const value=i*20;

    const y=
      top+
      graphH-
      (value/maxValue)*graphH;

    x.beginPath();
    x.setLineDash([2,4]);
    x.moveTo(left,y);
    x.lineTo(w-right,y);

    x.strokeStyle='#dcecef';
    x.lineWidth=1;
    x.stroke();

    x.setLineDash([]);

    x.fillStyle='#607d86';
    x.fillText(value,left-10,y);
  }

  /* ---------- BARS ---------- */

  const groupWidth=graphW/days.length;

  const barWidth=Math.min(18,groupWidth*0.25);

  days.forEach((day,i)=>{

    const center=
      left+
      groupWidth*i+
      groupWidth/2;

    /* TEAL — Samples processed */

    const processedHeight=
      (processed[i]/maxValue)*graphH;

    const processedX=
      center-barWidth-2;

    const processedY=
      top+graphH-processedHeight;

    x.fillStyle='#0798b2';

    x.fillRect(
      processedX,
      processedY,
      barWidth,
      processedHeight
    );


    /* ORANGE — AI flagged */

    const flaggedHeight=
      (flagged[i]/maxValue)*graphH;

    const flaggedX=
      center+2;

    const flaggedY=
      top+graphH-flaggedHeight;

    x.fillStyle='#f5a313';

    x.fillRect(
      flaggedX,
      flaggedY,
      barWidth,
      flaggedHeight
    );


    /* DAY LABEL */

    x.fillStyle='#607d86';

    x.font='12px Arial';

    x.textAlign='center';

    x.textBaseline='top';

    x.fillText(
      day,
      center,
      top+graphH+12
    );

  });

  /* ---------- RESET LINE STYLE ---------- */

  x.setLineDash([]);
}
function startDashboard(){

  // Keep the Dashboard Sample ID synced with the latest completed scan.
  const latest = JSON.parse(
    localStorage.getItem('incLatestScan') || 'null'
  );

  const sampleIdElement = document.getElementById('latestScan');

  if (sampleIdElement) {
    sampleIdElement.textContent = latest?.sampleId || '—';
  }

  drawTrend();
  drawBars();

  clearInterval(dashTimer);

  dashTimer=setInterval(()=>{

    /* =========================
       NEW LIVE BIOMARKER READING
    ========================= */

    const lastG=
      dashboardTrendData.glucose[
        dashboardTrendData.glucose.length-1
      ];

    const lastCRP=
      dashboardTrendData.crp[
        dashboardTrendData.crp.length-1
      ];

    const lastHB=
      dashboardTrendData.hb[
        dashboardTrendData.hb.length-1
      ];


    /*
      Small realistic movement
    */

    const newG=
      Math.max(
        80,
        Math.min(
          115,
          lastG+(Math.random()*6-3)
        )
      );


    const newCRP=
      Math.max(
        1,
        Math.min(
          6,
          lastCRP+(Math.random()*0.8-0.4)
        )
      );


    const newHB=
      Math.max(
        12.5,
        Math.min(
          15,
          lastHB+(Math.random()*0.4-0.2)
        )
      );


    /* =========================
       REMOVE OLD READING
    ========================= */

    dashboardTrendData.glucose.shift();
    dashboardTrendData.crp.shift();
    dashboardTrendData.hb.shift();


    /* =========================
       ADD NEW READING
    ========================= */

    dashboardTrendData.glucose.push(
      Number(newG.toFixed(1))
    );

    dashboardTrendData.crp.push(
      Number(newCRP.toFixed(1))
    );

    dashboardTrendData.hb.push(
      Number(newHB.toFixed(1))
    );


    /* =========================
       QUALITY
    ========================= */

    const q=
      (95+Math.random()*4).toFixed(1);

    document.getElementById(
      'qualityValue'
    ).textContent=q+'%';

    document.getElementById(
      'qualityBar'
    ).style.width=q+'%';


    /* REDRAW */

    dashboardHoverIndex=-1;

    trendTooltip.style.display='none';

    drawTrend();

    drawBars();

  },3000);

}
/* ---------- MONITORING: LIVE TELEMETRY ---------- */

let teleRun = true;
let teleTimer = null;

let teleSignal = Array.from({length:20}, () => 86 + Math.random()*8);
let teleHeart  = Array.from({length:20}, () => 70 + Math.random()*8);
let teleSpo2   = Array.from({length:20}, () => 97 + Math.random()*2);

let telemetryHoverIndex = -1;

function drawTelemetry(){

  const c = document.getElementById('telemetryChart');

  if(!c || !document.getElementById('monitoring').classList.contains('active')) return;

  const r = c.getBoundingClientRect();
  const d = window.devicePixelRatio || 1;

  const cssWidth = Math.max(500, r.width);
  const cssHeight = 260;

  const w = cssWidth * d;
  const h = cssHeight * d;

  c.width = w;
  c.height = h;

  const x = c.getContext('2d');

  x.clearRect(0,0,w,h);

  /* =========================
     GRAPH GRID
  ========================= */

  x.strokeStyle = '#dfeaec';
  x.lineWidth = 1 * d;

  for(let i=0;i<5;i++){

    const y = 25*d + i*((h-65*d)/4);

    x.beginPath();
    x.moveTo(45*d,y);
    x.lineTo(w-15*d,y);
    x.stroke();

  }


  /* =========================
     Y AXIS
  ========================= */

  x.fillStyle = '#55727d';
  x.font = `${12*d}px Arial`;
  x.textAlign = 'right';

  const labels = [105,90,75,60,45];

  labels.forEach((v,i)=>{

    const y = 29*d + i*((h-65*d)/4);

    x.fillText(v,38*d,y);

  });


  /* =========================
     DRAW WAVE
  ========================= */

  function drawWave(values,min,max,color){

    x.beginPath();

    values.forEach((v,i)=>{

      const px =
        50*d +
        i*((w-70*d)/(values.length-1));

      const normalized =
        (v-min)/(max-min);

      const py =
        25*d +
        (1-normalized)*(h-65*d);

      if(i===0){

        x.moveTo(px,py);

      }else{

        /*
          Slightly smoother waveform
        */

        const previous = values[i-1];

        const previousX =
          50*d +
          (i-1)*((w-70*d)/(values.length-1));

        const previousNormalized =
          (previous-min)/(max-min);

        const previousY =
          25*d +
          (1-previousNormalized)*(h-65*d);

        const controlX =
          (previousX+px)/2;

        x.bezierCurveTo(
          controlX,
          previousY,
          controlX,
          py,
          px,
          py
        );

      }

    });

    x.strokeStyle = color;
    x.lineWidth = 2.5*d;
    x.lineJoin = 'round';
    x.lineCap = 'round';

    x.stroke();

  }


  drawWave(
    teleSignal,
    45,
    105,
    '#078e9d'
  );

  drawWave(
    teleHeart,
    45,
    105,
    '#ff4b3e'
  );

  drawWave(
    teleSpo2,
    45,
    105,
    '#00a889'
  );


  /* =========================
     CURRENT VALUE DOTS
  ========================= */

  function drawDot(values,min,max,color){

    const i = values.length-1;

    const px =
      50*d +
      i*((w-70*d)/(values.length-1));

    const normalized =
      (values[i]-min)/(max-min);

    const py =
      25*d +
      (1-normalized)*(h-65*d);

    x.beginPath();

    x.arc(
      px,
      py,
      4*d,
      0,
      Math.PI*2
    );

    x.fillStyle = color;

    x.fill();

  }


  drawDot(
    teleSignal,
    45,
    105,
    '#078e9d'
  );

  drawDot(
    teleHeart,
    45,
    105,
    '#ff4b3e'
  );

  drawDot(
    teleSpo2,
    45,
    105,
    '#00a889'
  );


  /* =========================
     HOVER TOOLTIP
  ========================= */

  if(
    telemetryHoverIndex >= 0 &&
    telemetryHoverIndex < teleSignal.length
  ){

    const i = telemetryHoverIndex;

    const px =
      50*d +
      i*((w-70*d)/(teleSignal.length-1));


    const signal =
      Math.round(teleSignal[i]);

    const heart =
      Math.round(teleHeart[i]);

    const spo2 =
      Math.round(teleSpo2[i]);


    /*
      Highlight vertical cursor line
    */

    x.strokeStyle = '#b8cdd2';
    x.lineWidth = 1*d;

    x.beginPath();

    x.moveTo(px,20*d);
    x.lineTo(px,h-35*d);

    x.stroke();


    /*
      Tooltip dimensions
    */

    const boxW = 190*d;
    const boxH = 105*d;

    let boxX = px + 12*d;

    if(boxX + boxW > w){

      boxX = px - boxW - 12*d;

    }

    let boxY = 30*d;

    /*
      Tooltip background
    */

    x.fillStyle = 'rgba(255,255,255,0.97)';

    x.beginPath();

    x.roundRect(
      boxX,
      boxY,
      boxW,
      boxH,
      10*d
    );

    x.fill();

    x.strokeStyle = '#d8e7ea';
    x.lineWidth = 1*d;

    x.stroke();


    /*
      Tooltip title
    */

    x.textAlign = 'left';

    x.fillStyle = '#183d48';

    x.font = `bold ${12*d}px Arial`;

    x.fillText(
      'Live telemetry',
      boxX+12*d,
      boxY+20*d
    );


    /*
      Sensor signal
    */

    x.fillStyle = '#078e9d';

    x.fillRect(
      boxX+12*d,
      boxY+34*d,
      9*d,
      9*d
    );

    x.fillStyle = '#45636d';

    x.font = `${11*d}px Arial`;

    x.fillText(
      `Sensor signal: ${signal}%`,
      boxX+28*d,
      boxY+42*d
    );


    /*
      Heart rate
    */

    x.fillStyle = '#ff4b3e';

    x.fillRect(
      boxX+12*d,
      boxY+54*d,
      9*d,
      9*d
    );

    x.fillStyle = '#45636d';

    x.fillText(
      `Heart rate: ${heart} bpm`,
      boxX+28*d,
      boxY+62*d
    );


    /*
      SpO2
    */

    x.fillStyle = '#00a889';

    x.fillRect(
      boxX+12*d,
      boxY+74*d,
      9*d,
      9*d
    );

    x.fillStyle = '#45636d';

    x.fillText(
      `SpO₂: ${spo2}%`,
      boxX+28*d,
      boxY+82*d
    );

  }

}
/* ====GRAPH HOVER INTERACTION==== */

const telemetryCanvas =
  document.getElementById('telemetryChart');

if(telemetryCanvas){

  telemetryCanvas.addEventListener(
    'mousemove',
    function(e){

      const rect =
        telemetryCanvas.getBoundingClientRect();

      const mouseX =
        e.clientX - rect.left;

      const graphLeft = 50;

      const graphRight =
        rect.width - 20;

      if(
        mouseX < graphLeft ||
        mouseX > graphRight
      ){

        telemetryHoverIndex = -1;

        drawTelemetry();

        return;

      }


      /*
        Find nearest reading
      */

      const ratio =
        (mouseX-graphLeft) /
        (graphRight-graphLeft);

      let index =
        Math.round(
          ratio*(teleSignal.length-1)
        );


      index =
        Math.max(
          0,
          Math.min(
            teleSignal.length-1,
            index
          )
        );


      telemetryHoverIndex = index;

      drawTelemetry();

    }
  );


  telemetryCanvas.addEventListener(
    'mouseleave',
    function(){

      telemetryHoverIndex = -1;

      drawTelemetry();

    }
  );

}
/* ---------- LIVE PARAMETER VALUES ---------- */

function renderParameters(data){

  const viscosity = data
    ? data.viscosity
    : (3.7 + Math.random()*0.4);

  const flow = data
    ? data.flow
    : (5.0 + Math.random()*0.8);

  const glucose = data
    ? data.glucose
    : Math.round(94 + Math.random()*8);

  const hemoglobin = data
    ? data.hemoglobin
    : (13.7 + Math.random()*0.6);

  const ph = data
    ? data.ph
    : (7.36 + Math.random()*0.06);

  const crp = data
    ? data.crp
    : (1.5 + Math.random());

  const heart = Math.round(teleHeart.at(-1));
  const spo2 = Math.round(teleSpo2.at(-1));


  const a = [

    ['BLOOD VISCOSITY', viscosity.toFixed(2)+' cP'],

    ['BLOOD FLOW RATE', flow.toFixed(1)+' mL/min'],

    ['GLUCOSE SIGNAL', glucose+' mg/dL'],

    ['HEMOGLOBIN SIGNAL', hemoglobin.toFixed(1)+' g/dL'],

    ['HEART RATE', heart+' bpm'],

    ['SpO₂ SIGNAL', spo2+'%'],

    ['BLOOD pH', ph.toFixed(2)],

    ['CRP SIGNAL', crp.toFixed(1)+' mg/L']

  ];


  document.getElementById('parameterGrid').innerHTML =

    a.map(v=>`

      <div class="parameter">

        <small>${v[0]}</small>

        <b>${v[1]}</b>

        <i style="width:${65+Math.random()*30}%"></i>

      </div>

    `).join('');

}


/* ---------- SENSOR FLEET ---------- */

function renderSensors(){

  document.getElementById('sensorGrid').innerHTML =

    Array.from({length:8},(_,i)=>{

      const off = i===5;

      const sig = off
        ? 22
        : 78 + Math.floor(Math.random()*20);

      return `

        <div class="sensor">

          <b>NB-${String(i+1).padStart(2,'0')}</b>

          <span class="online">
            ● ${off?'Offline':i===7?'Calibrating':'Online'}
          </span>

          <p>Module ${i+1} · ${sig}% signal</p>

          <div class="signal">

            <i style="width:${sig}%"></i>

          </div>

          <p>
            Battery ${off?22:65+Math.floor(Math.random()*30)}%
            · 3 sec telemetry
          </p>

        </div>

      `;

    }).join('');

}

/* ---------- REAL-TIME SCREENING EVALUATION ---------- */

function evaluateLiveScreening(readings) {
  const alerts = [];

  if (readings.glucose < 70 || readings.glucose > 125) {
    alerts.push({
      parameter: 'Glucose',
      value: readings.glucose,
      status: 'Review recommended'
    });
  }

  if (readings.spo2 < 95) {
    alerts.push({
      parameter: 'SpO₂',
      value: readings.spo2 + '%',
      status: 'Review recommended'
    });
  }

  if (readings.crp > 3) {
    alerts.push({
      parameter: 'CRP',
      value: readings.crp.toFixed(1) + ' mg/L',
      status: 'Review recommended'
    });
  }

  return {
    status: alerts.length ? 'Review recommended' : 'No configured alert',
    alerts
  };
}

/* ---------- GENERATE ONE REALISTIC LIVE READING ---------- */

function updateMonitoring(){

  if(!teleRun) return;


  /* Previous readings */

  const previousSignal = teleSignal[teleSignal.length - 1] ?? 90;
const previousHeart = teleHeart[teleHeart.length - 1] ?? 72;
const previousSpo2 = teleSpo2[teleSpo2.length - 1] ?? 98;

  const sig = Math.max(
    75,
    Math.min(
      98,
      previousSignal + (Math.random()-0.5)*5
    )
  );


  const hr = Math.max(
    64,
    Math.min(
      84,
      previousHeart + (Math.random()-0.5)*4
    )
  );


  const sp = Math.max(
    96,
    Math.min(
      100,
      previousSpo2 + (Math.random()-0.5)*1.2
    )
  );


  const tp = 36.5 + Math.random()*0.6;

  const viscosity =
    3.7 + Math.random()*0.4;

  const flow =
    5.0 + Math.random()*0.8;

  const glucose =
    94 + Math.round(Math.random()*8);

  const hemoglobin =
    13.7 + Math.random()*0.6;

  const ph =
    7.36 + Math.random()*0.06;

  const crp =
    1.5 + Math.random();


  /* Store EXACT readings used by graph */

  teleSignal.push(sig);
  teleHeart.push(hr);
  teleSpo2.push(sp);


  /* Keep last 20 readings */

  if(teleSignal.length>20) teleSignal.shift();
  if(teleHeart.length>20) teleHeart.shift();
  if(teleSpo2.length>20) teleSpo2.shift();


  /* Update top cards */

  document.getElementById('mSignal').textContent =
    Math.round(sig)+'%';

  document.getElementById('mSignalBar').style.width =
    sig+'%';


  document.getElementById('mHeart').textContent =
    Math.round(hr)+' bpm';


  document.getElementById('mSpo2').textContent =
    Math.round(sp)+'%';


  document.getElementById('mTemp').textContent =
    tp.toFixed(1)+' °C';


document.getElementById('mPh').textContent =
    Number(ph).toFixed(2);

const analysisPh = document.getElementById('ph');
if (analysisPh) {
    analysisPh.value = Number(ph).toFixed(2);
}

  /* Update parameter cards with SAME values */

  renderParameters({

    viscosity,

    flow,

    glucose,

    hemoglobin,

    ph,

    crp

  });


  /* Draw graph using SAME readings */

  drawTelemetry();

  /* Evaluate the latest simulated readings */

const screening = evaluateLiveScreening({
  glucose,
  spo2: sp,
  crp
});

const alertsBox = document.getElementById('monitorAlerts');

if (alertsBox) {
  alertsBox.innerHTML = screening.alerts.length
    ? screening.alerts.map(alert => `
        <div class="alert-item">
          <strong>${alert.parameter}</strong>
          <span>${alert.value}</span>
          <p>${alert.status}</p>
        </div>
      `).join('')
    : '<p>No configured screening alerts for the latest simulated readings.</p>';
}

  /* Send exact same readings to backend */

 /* apiPost('/api/telemetry',{

    sensor_id:'NB-01',

    signal:Math.round(sig),

    heart_rate:Math.round(hr),

    spo2:Math.round(sp),

    temperature:+tp.toFixed(1),

    viscosity:+viscosity.toFixed(2),

    flow_rate:+flow.toFixed(1),

    glucose,

    hemoglobin:+hemoglobin.toFixed(1),

    blood_ph:+ph.toFixed(2),

    crp:+crp.toFixed(1)

  }).catch(e=>
    console.warn(
      'Telemetry backend sync failed:',
      e.message
    )
  );
*/
}


/* ---------- START MONITORING ---------- */

function startMonitoring() {
  clearInterval(teleTimer);

  teleRun = true;

  renderSensors();
  drawTelemetry();

  // Refresh sensor readings and analysis every 3 seconds
  updateMonitoring();

  teleTimer = setInterval(() => {
    if (teleRun) {
      updateMonitoring();
    }
  }, 3000);
}

/* ---------- PAUSE / RESUME ---------- */

document
  .getElementById('pauseTelemetry')
  .addEventListener('click',()=>{

    teleRun = !teleRun;

    document.getElementById('pauseTelemetry').textContent =

      teleRun
        ? '|| Pause'
        : '▶ Resume';

  });

/* =====================================================
   INTELLINANOCARE - REFERENCE-MATCH PDF REPORT
   ===================================================== */

document.getElementById('exportBtn')?.addEventListener('click', async () => {
    try {
        if (!window.jspdf || !window.jspdf.jsPDF) {
            alert('PDF library not loaded. Please reload the page.');
            return;
        }

        const { jsPDF } = window.jspdf;

        // Build a report with the reference wording and emojis.
        const report = document.createElement('div');

        report.style.cssText = `
            position: fixed;
            left: -10000px;
            top: 0;
            width: 720px;
            padding: 38px 48px;
            background: #ffffff;
            color: #222222;
            font-family: Arial, "Segoe UI Emoji", "Apple Color Emoji", sans-serif;
            font-size: 14px;
            line-height: 1.45;
            box-sizing: border-box;
        `;

        const latestScan = (() => {
            try {
                return JSON.parse(localStorage.getItem('incLatestScan') || '{}');
            } catch {
                return {};
            }
        })();

        let savedResults = [];
        try {
            savedResults = JSON.parse(localStorage.getItem('incResultsFinal') || '[]');
        } catch {
            savedResults = [];
        }

        if (!Array.isArray(savedResults)) savedResults = [];

        const latestResult = savedResults[0] || {};

        const sampleId =
            latestScan.sampleId ||
            latestScan.id ||
            latestResult.id ||
            'SMP-0000';

        const generated = new Date().toLocaleString();

        // Use saved values when available; reference values are fallbacks.
        const overallRisk = latestResult.risk || latestScan.risk || 'Moderate';

        const riskScore =
            latestResult.score ?? latestScan.score ?? '45%';

        const parameters =
            latestScan.parameters ?? latestResult.parameters ?? 12;

        const viscosity =
            latestScan.viscosity ?? latestResult.viscosity ?? '3.9 mPa·s';

        const categories = [
            ['Diabetes', latestScan.diabetesRisk ?? latestResult.diabetesRisk ?? '35%'],
            ['Cardiovascular', latestScan.cardiovascularRisk ?? latestResult.cardiovascularRisk ?? '42%'],
            ['Anemia', latestScan.anemiaRisk ?? latestResult.anemiaRisk ?? '20%'],
            ['Infection', latestScan.infectionRisk ?? latestResult.infectionRisk ?? '25%'],
            ['Inflammation', latestScan.inflammationRisk ?? latestResult.inflammationRisk ?? '38%'],
            ['Metabolic', latestScan.metabolicRisk ?? latestResult.metabolicRisk ?? '48%'],
            ['Kidney-Related', latestScan.kidneyRisk ?? latestResult.kidneyRisk ?? '22%'],
            ['Liver-Related', latestScan.liverRisk ?? latestResult.liverRisk ?? '18%']
        ];

        const styles = `
            * { box-sizing: border-box; }
            h1 {
                font-size: 23px;
                margin: 0 0 5px;
                letter-spacing: 1px;
                color: #168cbd;
            }
            h2 {
                font-size: 17px;
                margin: 0 0 10px;
                color: #233b57;
            }
            h3 {
                font-size: 16px;
                margin: 20px 0 10px;
                color: #233b57;
            }
            .meta {
                font-size: 11px;
                color: #626b77;
                margin-bottom: 20px;
            }
            table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                margin: 8px 0 18px;
                font-size: 12px;
            }
            th, td {
                border: 1px solid #d7dee8;
                text-align: left;
                padding: 6px 8px;
                line-height: 1.3;
                overflow-wrap: break-word;
            }
            th {
                background: #edf3f9;
                color: #233b57;
                font-weight: 700;
            }
            
.care {
    display: block;
    width: 100%;
    margin: 0 0 10px 0;
    padding: 10px 12px;
    border: 1px solid #d7dee8;
    border-radius: 8px;
    background: #ffffff;
    box-sizing: border-box;
    break-inside: avoid;
    page-break-inside: avoid;
}

.care-title {
    display: block;
    font-size: 13px;
    font-weight: bold;
    margin: 0 0 4px 0;
    color: #233b57;
}

.care p {
    font-size: 12px;
    margin: 0;
    line-height: 1.45;
    color: #222222;
}

            .disclaimer {
                font-size: 11px;
                line-height: 1.45;
                margin-top: 18px;
            }
            .page-break {
                break-before: page;
                page-break-before: always;
                height: 1px;
            }
        `;

        report.innerHTML = `
            <style>${styles}</style>

            
<div class="pdf-brand">
    <img
        src="assets/intellinanocare-logo.jpeg"
        alt="IntelliNanoCare Logo"
        class="pdf-brand-icon"
    >
    <div class="pdf-brand-name">
        <span class="pdf-brand-intelli">INTELLI</span><span class="pdf-brand-nanocare">NANOCARE</span>
    </div>
</div>

<h2>Comprehensive AI Health Risk Screening Report</h2>


            <div class="meta">
                Sample ID: ${escapeHtml(sampleId)} · Generated: ${escapeHtml(generated)}
            </div>

            <h3 style="margin-top:0">Overall Risk Profile</h3>

            <table>
                <thead>
                    <tr>
                        <th>Overall Risk</th>
                        <th>Risk Score</th>
                        <th>Parameters</th>
                        <th>Blood Viscosity</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td>${escapeHtml(overallRisk)}</td>
                        <td>${escapeHtml(formatRiskScore(riskScore))}</td>
                        <td>${escapeHtml(parameters)}</td>
                        <td>${escapeHtml(formatViscosity(viscosity))}</td>
                    </tr>
                </tbody>
            </table>

            <h3>Risk Categories</h3>

            <table>
                <thead>
                    <tr><th>Category</th><th>Risk</th></tr>
                </thead>
                <tbody>
                    ${categories.map(([name, value]) => `
                        <tr>
                            <td>${escapeHtml(name)}</td>
                            <td>${escapeHtml(value)}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>

            <h3>Recommended Care &amp; Lifestyle Guidance</h3>

            <div class="care">
                <div class="care-title">🥗 Balanced Nutrition</div>
                <p>Prefer vegetables, fruits, whole grains, legumes and appropriate protein. Limit excessive processed foods and added sugars.</p>
            </div>

            <div class="care">
                <div class="care-title">💧 Hydration</div>
                <p>Maintain adequate hydration unless a healthcare professional has advised fluid restriction.</p>
            </div>

            <div class="care">
                <div class="care-title">🚶 Regular Physical Activity</div>
                <p>Include suitable regular physical activity and reduce prolonged sitting.</p>
            </div>

            <div class="care">
                <div class="care-title">😴 Healthy Sleep</div>
                <p>Maintain a consistent sleep schedule and aim for adequate, good-quality sleep.</p>
            </div>

            <div class="care">
                <div class="care-title">🧘 Stress Management</div>
                <p>Consider breathing exercises, meditation, gentle exercise or other healthy stress-management practices.</p>
            </div>

            <div class="care">
                <div class="care-title">🩺 Clinical Confirmation</div>
                <p>Discuss concerning screening results with a qualified healthcare professional and consider appropriate laboratory confirmation.</p>
            </div>

            <div class="disclaimer">
                <strong>Prototype &amp; Medical Disclaimer:</strong>
                INTELLINANOCARE is a prototype demonstration platform.
                Nano-biosensor readings and AI-generated risk scores may be simulated
                and are not medical diagnoses. Guidance is general wellness information
                and does not replace professional medical advice, diagnosis or treatment.
            </div>
        `;

        document.body.appendChild(report);

       
        // Render HTML to a canvas, preserving browser-supported emojis.
        if (typeof window.html2canvas !== 'function') {
            report.remove();
            alert(
                'The PDF image-rendering library is missing. Add the html2canvas script shown below the code.'
            );
            return;
        }

        const canvas = await window.html2canvas(report, {
            scale: 2,
            backgroundColor: '#ffffff',
            useCORS: true,
            logging: false
        });

        // Remove the temporary report after rendering.
        report.remove();

        if (!canvas || canvas.width === 0 || canvas.height === 0) {
            throw new Error('The report canvas is empty or unavailable.');
        }

        // Create the PDF document.
        const pdf = new jsPDF({
            orientation: 'portrait',
            unit: 'mm',
            format: 'a4',
            compress: true
        });

        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const margin = 14;

        const printableWidth = pageWidth - margin * 2;
        const printableHeight = pageHeight - margin * 2;

        // Calculate the number of canvas pixels that fit on one A4 page.
        const sourcePixelsPerMm = canvas.width / printableWidth;
        const pageHeightPx = Math.floor(
            printableHeight * sourcePixelsPerMm
        );

        let sourceOffset = 0;
        let pageNumber = 0;

        // Render the report as separate A4 pages.
        while (sourceOffset < canvas.height) {
            const heightThisPagePx = Math.min(
                pageHeightPx,
                canvas.height - sourceOffset
            );

            const pageCanvas = document.createElement('canvas');
            pageCanvas.width = canvas.width;
            pageCanvas.height = heightThisPagePx;

            const ctx = pageCanvas.getContext('2d');

            if (!ctx) {
                throw new Error(
                    'Unable to create the canvas for the PDF page.'
                );
            }

            // Use a white background.
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(
                0,
                0,
                pageCanvas.width,
                pageCanvas.height
            );

            // Copy only the current page's section of the report.
            ctx.drawImage(
                canvas,
                0,
                sourceOffset,
                canvas.width,
                heightThisPagePx,
                0,
                0,
                canvas.width,
                heightThisPagePx
            );

            const pageImage = pageCanvas.toDataURL(
                'image/jpeg',
                0.95
            );

            const imageHeightMm =
                heightThisPagePx / sourcePixelsPerMm;

            // Create a new page only when necessary.
            if (pageNumber > 0) {
                pdf.addPage();
            }

            // Add the current page image to the PDF.
            pdf.addImage(
                pageImage,
                'JPEG',
                margin,
                margin,
                printableWidth,
                imageHeightMm,
                undefined,
                'FAST'
            );

            sourceOffset += heightThisPagePx;
            pageNumber++;

            // Release temporary canvas memory.
            pageCanvas.width = 1;
            pageCanvas.height = 1;
        }

        // Download the completed PDF.
        pdf.save('INTELLINANOCARE_Report.pdf');

    } catch (error) {
        console.error('PDF export failed:', error);
        alert(
            'Unable to export the PDF. Please check the browser console.'
        );
    }
});

function escapeHtml(value) {
    return String(value ?? 'Not available').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[char]);
}

function formatRiskScore(value) {
    if (typeof value === 'number' && value <= 10) {
        return `${value * 10}%`;
    }

    return String(value);
}

function formatViscosity(value) {
    if (typeof value === 'number') {
        return `${value} mPa·s`;
    }

    return String(value);
}

function updateReportedSymptoms() {
    const symptomsField = document.getElementById('symptoms');

    if (!symptomsField) return;

    const possibleSources = [
        'reportedSymptoms',
        'patientSymptoms',
        'symptoms',
        'incSymptoms'
    ];

    let symptoms = '';

    // Check saved symptom data.
    for (const key of possibleSources) {
        const value = localStorage.getItem(key);

        if (value && value.trim() && value !== '[]' && value !== '{}') {
            try {
                const parsed = JSON.parse(value);
                symptoms = Array.isArray(parsed)
                    ? parsed.join(', ')
                    : typeof parsed === 'string'
                        ? parsed
                        : value;
            } catch {
                symptoms = value;
            }

            if (symptoms.trim()) break;
        }
    }

    symptomsField.value = symptoms.trim();
}

document.addEventListener('DOMContentLoaded', updateReportedSymptoms);
