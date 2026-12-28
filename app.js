// ============================================================================
// CONFIGURACIÓN RÁPIDA: Botón de pista/ayuda ("Mostrar Pista 💡")
// Cambiá a `true` para habilitar el botón en Modo Padawan, o dejalo en `false` para ocultarlo.
const ayuda_activa = true;
// ============================================================================

const DEFAULT_CERTS = [
    {
        id: 'cloud_practitioner',
        code: 'CLF-C02',
        name: 'Cloud Practitioner (CLF-C02) ✅',
        shortTitle: 'AWS CLF-C02 Practice Exam',
        folder: 'examenes/cloud_practitioner',
        estudioFolder: 'estudio/cloud_practitioner',
        passPercent: 70
    },
    {
        id: 'architect_associate',
        code: 'SAA-C03',
        name: 'Solutions Architect Associate (SAA-C03)',
        shortTitle: 'AWS SAA-C03 Practice Exam',
        folder: 'examenes/architect_associate',
        estudioFolder: 'estudio/architect_associate',
        passPercent: 72
    }
];

let certifications = [...DEFAULT_CERTS];
let currentCert = DEFAULT_CERTS[0];
let questions = [];
let currentIndex = 0;
let selectedOption = null;
let userAnswers = {};
let flaggedQuestions = [];
let currentExamFile = '';
let selectedDomain = '';
// true cuando el "Modo Examen" está activo: no se revela acierto/error hasta el final.
let examMode = false;
// true una vez que se mostró el veredicto final del Modo Examen. A partir de ahí
// SÍ se revelan respuestas y explicaciones al revisar las preguntas.
let examFinished = false;
// true cuando el usuario está revisa preguntas viniendo de la pantalla de resultados.
// Mientras esté activo, se muestra el botón "Volver a resultados" en cualquier pregunta.
let reviewingFromResults = false;

// Migra claves antiguas ("aws_exam_examenes/Archivo.json_*") al nuevo esquema por certificación
// ("aws_exam_examenes/cloud_practitioner/Archivo.json_*") para no perder el progreso previo.
function migrateLegacyKeyName(key) {
    if (typeof key !== 'string') return key;
    const match = key.match(/^aws_exam_examenes\/([^\/]+\.json)_(.+)$/);
    if (match) {
        return `aws_exam_examenes/cloud_practitioner/${match[1]}_${match[2]}`;
    }
    return key;
}

function migrateLegacyProgress() {
    try {
        const toCopy = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (!key) continue;
            const migrated = migrateLegacyKeyName(key);
            if (migrated !== key && localStorage.getItem(migrated) === null) {
                toCopy.push([migrated, localStorage.getItem(key)]);
            }
        }
        toCopy.forEach(([k, v]) => localStorage.setItem(k, v));

        const legacyActive = localStorage.getItem('aws_active_exam');
        if (legacyActive && /^examenes\/[^\/]+\.json$/i.test(legacyActive)) {
            const fileName = legacyActive.split('/').pop();
            if (!localStorage.getItem('aws_active_exam_cloud_practitioner')) {
                localStorage.setItem('aws_active_exam_cloud_practitioner', `examenes/cloud_practitioner/${fileName}`);
            }
        }
    } catch (e) {}
}

async function loadCertificationsConfig() {
    try {
        const res = await fetch(`certs.json?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
            const list = await res.json();
            if (Array.isArray(list) && list.length > 0) {
                certifications = list;
            }
        }
    } catch (e) {}
}

function setQuizControlsVisible(visible) {
    const actions = document.querySelector('#quiz-body .actions:not(.sync-actions)');
    const flaggedBox = document.querySelector('.flagged-container');
    if (actions) actions.style.display = visible ? 'flex' : 'none';
    if (flaggedBox) flaggedBox.style.display = visible ? 'block' : 'none';
}

async function initApp() {
    migrateLegacyProgress();
    await loadCertificationsConfig();

    const certSelector = document.getElementById('cert-selector');
    if (certSelector) {
        certSelector.innerHTML = '';
        certifications.forEach((cert) => {
            const opt = document.createElement('option');
            opt.value = cert.id;
            opt.innerText = cert.name;
            certSelector.appendChild(opt);
        });
    }

    const urlParams = new URLSearchParams(window.location.search);
    const certParam = urlParams.get('cert');
    const examParam = urlParams.get('exam');
    const savedCertId = localStorage.getItem('aws_active_cert');

    let targetCert = certifications[0];
    if (certParam && certifications.some(c => c.id === certParam || c.code.toLowerCase() === certParam.toLowerCase())) {
        targetCert = certifications.find(c => c.id === certParam || c.code.toLowerCase() === certParam.toLowerCase());
    } else if (savedCertId && certifications.some(c => c.id === savedCertId)) {
        targetCert = certifications.find(c => c.id === savedCertId);
    }

    await loadCertification(targetCert.id, examParam);
}

async function loadCertification(certId, preferredExam = null) {
    const found = certifications.find(c => c.id === certId) || certifications[0];
    currentCert = found;
    localStorage.setItem('aws_active_cert', currentCert.id);
    notifyCloudPreferences();

    const certSelector = document.getElementById('cert-selector');
    if (certSelector) certSelector.value = currentCert.id;

    const cleanTitle = (currentCert.name || 'AWS Practice Exam').replace(/\s*✅\s*$/, '');
    document.title = `${cleanTitle} - Simulador AWS`;
    const titleEl = document.getElementById('app-title');
    if (titleEl) {
        titleEl.innerText = currentCert.shortTitle || cleanTitle;
    }

    const examSelector = document.getElementById('exam-selector');
    examSelector.innerHTML = '<option value="">Cargando exámenes...</option>';

    const examFiles = await discoverExamFiles(currentCert.folder);
    examSelector.innerHTML = '';

    if (examFiles.length === 0) {
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.innerText = '(Sin exámenes cargados aún)';
        examSelector.appendChild(emptyOpt);

        questions = [];
        currentExamFile = '';
        selectedDomain = '';
        userAnswers = {};
        flaggedQuestions = [];
        reviewingFromResults = false;
        examMode = false;
        examFinished = false;
        populateDomainFilter();
        updateExamModeUI();

        document.getElementById('results-body').style.display = 'none';
        document.getElementById('quiz-body').style.display = 'block';
        document.getElementById('options-container').innerHTML = '';
        document.getElementById('hint-box').style.display = 'none';
        document.getElementById('explanation-box').style.display = 'none';
        document.getElementById('translation-box').style.display = 'none';
        document.getElementById('progress-text').innerText = '0 exámenes';
        document.getElementById('progress-bar').style.width = '0%';
        setQuizControlsVisible(false);
        renderNavPanel();
        updateActiveContextUI();

        document.getElementById('question-text').innerText =
            `Todavía no hay exámenes cargados para ${cleanTitle}.\n\n` +
            `Cuando agregues archivos .json dentro de "${currentCert.folder}/" (y los listes en "${currentCert.folder}/exams.json"), aparecerán automáticamente en este selector.`;
        return;
    }

    setQuizControlsVisible(true);

    examFiles.forEach((examFile) => {
        const option = document.createElement('option');
        option.value = examFile;
        option.innerText = getExamLabel(examFile);
        examSelector.appendChild(option);
    });

    const lastExam = localStorage.getItem(`aws_active_exam_${currentCert.id}`);
    const baseName = (file) => file.split('/').pop().replace(/\.json$/i, '');

    let targetExam = examFiles[0];
    if (preferredExam && examFiles.includes(preferredExam)) {
        targetExam = preferredExam;
    } else if (preferredExam && examFiles.some(f => baseName(f) === baseName(preferredExam))) {
        targetExam = examFiles.find(f => baseName(f) === baseName(preferredExam));
    } else if (lastExam && examFiles.includes(lastExam)) {
        targetExam = lastExam;
    }

    currentExamFile = targetExam;
    examSelector.value = currentExamFile;
    await loadExam(currentExamFile);
}

function changeCertification(certId) {
    if (!certId || (currentCert && certId === currentCert.id)) return;
    loadCertification(certId);
}

function getExamLabel(examFile) {
    return examFile.split('/').pop().replace(/\.json$/i, '');
}

// Normaliza cualquier entrada (ej. "Examen1.json" o "examenes/cloud_practitioner/Examen1.json")
// al formato estándar "<certFolder>/<nombre>.json".
function normalizeExamPath(file, certFolder = currentCert.folder) {
    if (typeof file !== 'string') return '';
    const cleanName = file.trim().split('/').pop();
    if (!cleanName || !cleanName.toLowerCase().endsWith('.json') || cleanName.toLowerCase() === 'exams.json' || cleanName.toLowerCase() === 'certs.json') {
        return '';
    }
    return `${certFolder}/${cleanName}`;
}

// Sincroniza la lista de exams.json contra los archivos reales de la carpeta de la certificación:
function syncExamsJsonWithFolder(examsJsonList, folderFiles, certFolder) {
    const normalizedJsonList = [];
    examsJsonList.forEach((entry) => {
        const normalized = normalizeExamPath(entry, certFolder);
        if (normalized && !normalizedJsonList.includes(normalized)) {
            normalizedJsonList.push(normalized);
        }
    });

    if (folderFiles.length === 0) {
        return normalizedJsonList;
    }

    const folderSet = new Set(folderFiles.map(f => normalizeExamPath(f, certFolder)).filter(Boolean));
    const sameCount = normalizedJsonList.length === folderSet.size;

    const syncedList = normalizedJsonList.filter((examPath) => folderSet.has(examPath));

    folderSet.forEach((folderExam) => {
        if (!syncedList.includes(folderExam)) {
            syncedList.push(folderExam);
        }
    });

    if (!sameCount || syncedList.length !== normalizedJsonList.length || normalizedJsonList.some((f, i) => f !== syncedList[i])) {
        console.info(
            `[Sync exams.json] Sincronizado con carpeta ${certFolder}/: exams.json tenía ${normalizedJsonList.length}, carpeta tiene ${folderSet.size}. Lista final: ${syncedList.length} exámenes.`
        );
    }

    return syncedList;
}

async function discoverExamFiles(certFolder = currentCert.folder) {
    const cacheBuster = `t=${Date.now()}`;

    // 1. Leer la lista actual de <certFolder>/exams.json
    let examsJsonList = [];
    let examsJsonLoaded = false;
    try {
        const res = await fetch(`${certFolder}/exams.json?${cacheBuster}`, { cache: 'no-store' });
        if (res.ok) {
            const list = await res.json();
            if (Array.isArray(list)) {
                examsJsonList = list;
                examsJsonLoaded = true;
            }
        }
    } catch (e) {}

    // 2. Obtener los archivos reales presentes en la carpeta <certFolder>/
    const folderCandidates = new Set();

    // 2a. Descubrimiento local de directorio (por ej. python -m http.server o Live Server)
    try {
        const dirFiles = await discoverExamFilesFromDirectory(certFolder);
        dirFiles.forEach((f) => {
            const norm = normalizeExamPath(f, certFolder);
            if (norm) folderCandidates.add(norm);
        });
    } catch (e) {}

    // 2b. Si estamos en GitHub Pages (o si el listado local no devolvió archivos),
    // consultar API de GitHub para listar la carpeta <certFolder>/
    if (location.hostname.includes('github.io') || (!examsJsonLoaded && folderCandidates.size === 0)) {
        try {
            let user = 'sebaslopez1984';
            let repo = 'examenes_aws';
            let examDirPath = certFolder;

            if (location.hostname.includes('github.io')) {
                const parts = location.pathname.split('/').filter(Boolean);
                if (parts[0]) repo = parts[0];
                const hostUser = location.hostname.split('.')[0];
                if (hostUser) user = hostUser;
                const subDir = parts.slice(1, -1).join('/');
                examDirPath = subDir ? `${subDir}/${certFolder}` : certFolder;
            }

            const apiRes = await fetch(`https://api.github.com/repos/${user}/${repo}/contents/${examDirPath}?${cacheBuster}`, { cache: 'no-store' });
            if (apiRes.ok) {
                const contents = await apiRes.json();
                if (Array.isArray(contents)) {
                    contents.forEach((item) => {
                        if (item.name && item.name.endsWith('.json') && item.name !== 'exams.json' && item.size > 0) {
                            folderCandidates.add(`${certFolder}/${item.name}`);
                        }
                    });
                }
            }
        } catch (e) {}
    }

    // 3. Sincronizar lista
    let candidateList = syncExamsJsonWithFolder(examsJsonList, [...folderCandidates], certFolder);

    // 4. Solo si ni exams.json ni el directorio pudieron leerse, probar patrones básicos
    if (!examsJsonLoaded && candidateList.length === 0) {
        const fallback = new Set();
        for (let i = 1; i <= 15; i++) fallback.add(`${certFolder}/Examen${i}.json`);
        for (let i = 1; i <= 10; i++) fallback.add(`${certFolder}/Examen_Dominio${i}.json`);
        for (let i = 1; i <= 10; i++) fallback.add(`${certFolder}/Examen_practica_udemy${i}.json`);
        candidateList = [...fallback];
    }

    // 5. Verificar que cada archivo exista realmente en <certFolder>/ y sea JSON válido
    const checkPromises = candidateList.map(async (file) => {
        try {
            const res = await fetch(`${file}?${cacheBuster}`, { cache: 'no-store' });
            if (!res.ok) return null;
            const text = await res.text();
            if (!text || text.trim().length <= 2) return null;
            JSON.parse(text);
            return file;
        } catch (e) {
            return null;
        }
    });

    const validFiles = (await Promise.all(checkPromises)).filter(Boolean);

    return validFiles.sort((firstFile, secondFile) =>
        firstFile.localeCompare(secondFile, undefined, { numeric: true, sensitivity: 'base' })
    );
}

async function discoverExamFilesFromDirectory(certFolder = currentCert.folder) {
    try {
        const response = await fetch(`${certFolder}/?t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) return [];

        const directoryHtml = await response.text();
        const documentContent = new DOMParser().parseFromString(directoryHtml, 'text/html');
        const candidates = [];

        documentContent.querySelectorAll('a').forEach((link) => {
            const href = decodeURIComponent(link.getAttribute('href') || '').split('?')[0].split('#')[0].trim();
            const title = (link.getAttribute('title') || '').trim();
            const text = (link.textContent || '').trim();
            [href, title, text].forEach((val) => {
                if (/\.json$/i.test(val) && !/exams\.json$/i.test(val) && !/certs\.json$/i.test(val)) {
                    candidates.push(`${certFolder}/${val.split('/').pop()}`);
                }
            });
        });

        return [...new Set(candidates)];
    } catch (error) {
        return [];
    }
}

function normalizeQuestions(raw) {
    if (!raw) return [];
    const list = Array.isArray(raw) 
        ? raw 
        : (Array.isArray(raw.examen) ? raw.examen : (Array.isArray(raw.questions) ? raw.questions : []));

    return list.map((q, idx) => {
        let questionText = q.question || q.pregunta || `Pregunta ${idx + 1}`;
        if (!/^\s*\d+[\.\-\)]/.test(questionText)) {
            questionText = `${idx + 1}. ${questionText}`;
        }

        let options = [];
        if (Array.isArray(q.options)) {
            options = q.options;
        } else if (Array.isArray(q.opciones)) {
            options = q.opciones;
        } else if (q.opciones && typeof q.opciones === 'object') {
            options = Object.entries(q.opciones)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([letter, text]) => `${letter}. ${text}`);
        } else if (q.options && typeof q.options === 'object') {
            options = Object.entries(q.options)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([letter, text]) => `${letter}. ${text}`);
        }

        const letterMap = { 'A': 0, 'B': 1, 'C': 2, 'D': 3, 'E': 4, 'F': 5 };
        let correct = q.correct !== undefined ? q.correct : q.respuestas_correctas;

        if (Array.isArray(correct)) {
            const mapped = correct.map(item => {
                if (typeof item === 'number') return item;
                if (typeof item === 'string') {
                    const clean = item.trim().toUpperCase();
                    return letterMap[clean] !== undefined ? letterMap[clean] : parseInt(clean, 10);
                }
                return item;
            }).filter(i => !isNaN(i) && i !== undefined);
            correct = mapped.length === 1 ? mapped[0] : mapped;
        } else if (typeof correct === 'string') {
            const clean = correct.trim().toUpperCase();
            correct = letterMap[clean] !== undefined ? letterMap[clean] : (parseInt(clean, 10) || 0);
        }

        return {
            question: questionText,
            options: options,
            correct: correct !== undefined ? correct : 0,
            hint: q.hint || q.pista || '',
            explanation: q.explanation || q.explicacion || '',
            theme: q.theme || q.tema || '',
            question_en: q.question_en || '',
            options_en: Array.isArray(q.options_en) ? q.options_en : []
        };
    });
}

const NO_DOMAIN_VALUE = '__NO_DOMAIN__';

const DOMAIN_NUMBER_RULES = [
    // SAA-C03
    { num: 1, match: /arquitecturas\s+seguras/i },
    { num: 2, match: /arquitecturas\s+resilientes/i },
    { num: 3, match: /arquitecturas\s+de\s+alto\s+rendimiento/i },
    { num: 4, match: /arquitecturas\s+con\s+precio\s+optimizado|optimizadas\s+en\s+costos/i },
    // CLF-C02
    { num: 1, match: /^conceptos\s+de(l)?\s+(cloud|la\s+nube)/i },
    { num: 2, match: /^seguridad\s+y\s+(normativa|cumplimiento)/i },
    { num: 3, match: /^tecnolog[íi]a(\s+y\s+servicios)?/i },
    { num: 4, match: /^facturaci[óo]n/i }
];

function getDomainNumber(domain) {
    if (!domain) return null;
    const explicit = domain.match(/^dominio\s*(\d+)/i);
    if (explicit) return parseInt(explicit[1], 10);
    const rule = DOMAIN_NUMBER_RULES.find((r) => r.match.test(domain));
    return rule ? rule.num : null;
}

function formatDomainLabel(domain) {
    if (!domain) return '';
    if (/^dominio\s*\d+/i.test(domain)) return domain;
    const num = getDomainNumber(domain);
    return num ? `Dominio ${num} - ${domain}` : domain;
}

function compareDomains(a, b) {
    const numA = getDomainNumber(a);
    const numB = getDomainNumber(b);
    if (numA !== null && numB !== null && numA !== numB) {
        return numA - numB;
    }
    if (numA !== null && numB === null) return -1;
    if (numA === null && numB !== null) return 1;
    return a.localeCompare(b, 'es', { sensitivity: 'base' });
}

function getQuestionDomain(q) {
    return (q && q.theme && String(q.theme).trim()) ? String(q.theme).trim() : '';
}

function getFilteredIndices() {
    if (!selectedDomain) {
        return questions.map((_, idx) => idx);
    }
    const indices = [];
    questions.forEach((q, idx) => {
        const domain = getQuestionDomain(q);
        if (selectedDomain === NO_DOMAIN_VALUE) {
            if (!domain) indices.push(idx);
        } else if (domain === selectedDomain) {
            indices.push(idx);
        }
    });
    return indices;
}

function syncDomainSelectorUI() {
    const select = document.getElementById('domain-selector');
    if (select) {
        select.value = selectedDomain;
        select.classList.toggle('is-filtered', Boolean(selectedDomain));
    }
    updateActiveContextUI();
}

function updateActiveContextUI() {
    const pillText = document.getElementById('active-context-text');
    const drawerExamName = document.getElementById('drawer-current-exam-name');
    const resetBtn = document.getElementById('drawer-reset-btn');

    if (!currentExamFile) {
        if (pillText) pillText.textContent = 'Sin examen activo';
        if (drawerExamName) drawerExamName.textContent = '—';
        if (resetBtn) resetBtn.disabled = true;
        return;
    }

    const examLabel = getExamLabel(currentExamFile);
    let domainText = '';
    if (selectedDomain === NO_DOMAIN_VALUE) {
        domainText = 'Sin dominio';
    } else if (selectedDomain) {
        domainText = formatDomainLabel(selectedDomain);
    }

    if (pillText) {
        pillText.textContent = domainText ? `${examLabel} · ${domainText}` : examLabel;
    }
    if (drawerExamName) {
        drawerExamName.textContent = examLabel;
    }
    if (resetBtn) {
        resetBtn.disabled = false;
    }
}

function populateDomainFilter() {
    const group = document.getElementById('domain-filter-group');
    const select = document.getElementById('domain-selector');
    selectedDomain = '';
    if (!group || !select) return;

    const counts = {};
    let unthemedCount = 0;
    questions.forEach((q) => {
        const domain = getQuestionDomain(q);
        if (domain) {
            counts[domain] = (counts[domain] || 0) + 1;
        } else {
            unthemedCount++;
        }
    });

    const domains = Object.keys(counts).sort(compareDomains);

    // Mostrar el selector solo si el examen tiene dominios útiles para filtrar
    // (al menos 2 dominios distintos, o 1 dominio + preguntas sin dominio).
    const shouldShow = domains.length >= 2 || (domains.length === 1 && unthemedCount > 0);
    if (!shouldShow) {
        group.style.display = 'none';
        select.innerHTML = '<option value="">Todos los dominios</option>';
        syncDomainSelectorUI();
        return;
    }

    select.innerHTML = '';

    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.innerText = `Todos los dominios (${questions.length})`;
    select.appendChild(allOpt);

    domains.forEach((domain) => {
        const opt = document.createElement('option');
        opt.value = domain;
        opt.innerText = `${formatDomainLabel(domain)} (${counts[domain]})`;
        select.appendChild(opt);
    });

    if (unthemedCount > 0) {
        const noneOpt = document.createElement('option');
        noneOpt.value = NO_DOMAIN_VALUE;
        noneOpt.innerText = `Sin dominio (${unthemedCount})`;
        select.appendChild(noneOpt);
    }

    group.style.display = 'flex';
    syncDomainSelectorUI();
}

function changeDomainFilter(domain) {
    selectedDomain = domain || '';
    syncDomainSelectorUI();

    const filtered = getFilteredIndices();
    if (filtered.length > 0 && !filtered.includes(currentIndex)) {
        currentIndex = filtered[0];
    }

    if (document.getElementById('results-body').style.display === 'block') {
        reviewingFromResults = false;
        document.getElementById('results-body').style.display = 'none';
        document.getElementById('quiz-body').style.display = 'block';
        document.getElementById('return-results-btn').style.display = 'none';
    }

    renderQuestion();
}

async function loadExam(examFile) {
    try {
        const response = await fetch(examFile, { cache: 'no-store' });
        if (!response.ok) throw new Error(`No se pudo cargar ${examFile}`);

        currentExamFile = examFile;
        localStorage.setItem(`aws_active_exam_${currentCert.id}`, examFile);
        notifyCloudPreferences();

        const rawData = await response.json();
        questions = normalizeQuestions(rawData);
        populateDomainFilter();

        if (questions.length === 0) {
            document.getElementById('question-text').innerText = `El archivo '${examFile}' no contiene preguntas válidas.`;
            document.getElementById('options-container').innerHTML = '';
            document.getElementById('progress-text').innerText = '0 preguntas';
            document.getElementById('progress-bar').style.width = '0%';
            return;
        }

        currentIndex = 0;
        selectedOption = null;
        userAnswers = {};
        flaggedQuestions = [];
        loadProgress();

        // Asegurar que se vea la pantalla de preguntas (y no la de resultados)
        // al cargar/cambiar de examen, incluso si veníamos de la pantalla final.
        reviewingFromResults = false;
        document.getElementById('results-body').style.display = 'none';
        document.getElementById('quiz-body').style.display = 'block';
        document.getElementById('return-results-btn').style.display = 'none';

        renderQuestion();
    } catch (error) {
        document.getElementById('question-text').innerText = `Error al cargar el archivo '${examFile}'. Verifica que esté en la misma carpeta.`;
        console.error(error);
    }
}

function changeExam(examFile) {
    if (examFile === currentExamFile) return;
    loadExam(examFile);
}

function storageKey(name) {
    return `aws_exam_${currentExamFile}_${name}`;
}

function loadProgress() {
    const savedIndex = localStorage.getItem(storageKey('current_index'));
    const savedAnswers = localStorage.getItem(storageKey('answers'));
    const savedFlags = localStorage.getItem(storageKey('flags'));

    if (savedIndex !== null) currentIndex = parseInt(savedIndex, 10);
    if (savedAnswers !== null) userAnswers = JSON.parse(savedAnswers);
    if (savedFlags !== null) flaggedQuestions = JSON.parse(savedFlags);

    examMode = localStorage.getItem(storageKey('exam_mode')) === 'true';
    examFinished = localStorage.getItem(storageKey('exam_finished')) === 'true';
    updateExamModeUI();
}

function notifyCloudPreferences() {
    if (!window.cloudSync || !window.cloudSync.isSignedIn()) return;
    const activeExams = {};
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('aws_active_exam_')) {
            const certId = key.slice('aws_active_exam_'.length);
            const val = localStorage.getItem(key);
            if (certId && val) activeExams[certId] = val;
        }
    }
    window.cloudSync.savePreferences(currentCert ? currentCert.id : '', activeExams);
}

function saveProgress(options = {}) {
    if (!currentExamFile) return;
    const now = Date.now();
    localStorage.setItem(storageKey('current_index'), currentIndex);
    localStorage.setItem(storageKey('answers'), JSON.stringify(userAnswers));
    localStorage.setItem(storageKey('flags'), JSON.stringify(flaggedQuestions));
    localStorage.setItem(storageKey('exam_mode'), examMode);
    localStorage.setItem(storageKey('exam_finished'), examFinished);
    localStorage.setItem(storageKey('updated_at'), String(now));

    if (window.cloudSync) {
        window.cloudSync.saveExamProgress(
            currentExamFile,
            {
                currentIndex,
                answers: userAnswers,
                flags: flaggedQuestions,
                examMode,
                examFinished,
                updatedAt: now
            },
            options
        );
    }
}

window.onCloudProgressSynced = async function ({ prefsChanged } = {}) {
    if (!certifications || certifications.length === 0) return;
    const savedCertId = localStorage.getItem('aws_active_cert');
    if (prefsChanged && savedCertId && currentCert && savedCertId !== currentCert.id && certifications.some(c => c.id === savedCertId)) {
        await loadCertification(savedCertId);
        return;
    }
    if (currentExamFile) {
        const savedExamForCert = localStorage.getItem(`aws_active_exam_${currentCert.id}`);
        const examSelector = document.getElementById('exam-selector');
        if (
            prefsChanged &&
            savedExamForCert &&
            savedExamForCert !== currentExamFile &&
            examSelector &&
            Array.from(examSelector.options).some(opt => opt.value === savedExamForCert)
        ) {
            examSelector.value = savedExamForCert;
            await loadExam(savedExamForCert);
            return;
        }
        currentIndex = 0;
        selectedOption = null;
        userAnswers = {};
        flaggedQuestions = [];
        loadProgress();
        renderQuestion();
    }
};

// Actualiza el switch (Padawan/Jedi) y el banner según el estado del Modo Examen.
// Jedi = modo examen; Padawan = modo práctica.
function updateExamModeUI() {
    const sw = document.getElementById('mode-switch');
    const banner = document.getElementById('exam-mode-banner');
    if (sw) {
        sw.classList.toggle('jedi', examMode);
        sw.setAttribute('aria-checked', examMode ? 'true' : 'false');
    }
    if (banner) {
        banner.style.display = examMode ? 'block' : 'none';
    }
}

// Alterna entre modo Padawan (práctica) y modo Jedi (examen).
// Al cambiar, reinicia el avance de ESTE examen para empezar la simulación desde cero.
function toggleExamMode() {
    const activating = !examMode;
    const examName = getExamLabel(currentExamFile);
    const message = activating
        ? `¿Pasar a modo Jedi ⚔️ en "${examName}"?\n\nEs el modo examen: no verás si aciertas o fallas hasta terminar. Se reiniciará tu avance actual de este examen.`
        : `¿Volver a modo Padawan 🧑‍🎓 en "${examName}"?\n\nEs el modo práctica (con respuestas y explicaciones). Se reiniciará tu avance actual de este examen.`;

    if (!confirm(message)) return;

    examMode = activating;

    // Reiniciar el avance de este examen para empezar limpio.
    const filtered = getFilteredIndices();
    currentIndex = filtered.length > 0 ? filtered[0] : 0;
    userAnswers = {};
    flaggedQuestions = [];
    reviewingFromResults = false;
    examFinished = false;

    localStorage.removeItem(storageKey('current_index'));
    localStorage.removeItem(storageKey('answers'));
    localStorage.removeItem(storageKey('flags'));
    localStorage.removeItem(storageKey('exam_finished'));
    saveProgress({ immediate: true });

    document.getElementById('results-body').style.display = 'none';
    document.getElementById('quiz-body').style.display = 'block';
    document.getElementById('return-results-btn').style.display = 'none';

    updateExamModeUI();
    renderQuestion();
}

// Exporta TODO el progreso guardado (todos los exámenes) a un único archivo .json descargable.
function exportProgress() {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('aws_exam_')) {
            data[key] = localStorage.getItem(key);
        }
    }

    if (Object.keys(data).length === 0) {
        alert('Todavía no hay progreso para exportar.');
        return;
    }

    const payload = {
        type: 'aws-exam-progress',
        version: 1,
        exportedAt: new Date().toISOString(),
        data: data
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    // Marca de tiempo local AAAA-MM-DD_HH-MM-SS (guiones en la hora: los ":" no sirven en nombres de archivo)
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
    const link = document.createElement('a');
    link.href = url;
    link.download = `progreso_aws_${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

// Abre el selector de archivos para importar un progreso exportado previamente.
function importProgress() {
    document.getElementById('import-file-input').click();
}

function handleImportFile(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
        try {
            const payload = JSON.parse(reader.result);
            const data = (payload && payload.data && typeof payload.data === 'object')
                ? payload.data
                : payload; // admite también un objeto plano de claves

            const keys = Object.keys(data).filter(k => k.startsWith('aws_exam_'));
            if (keys.length === 0) {
                alert('El archivo no contiene un progreso válido.');
                return;
            }

            if (!confirm(`Se importará el progreso de este archivo y reemplazará el avance actual en este dispositivo. ¿Continuar?`)) {
                return;
            }

            keys.forEach(key => {
                const targetKey = migrateLegacyKeyName(key);
                localStorage.setItem(targetKey, data[key]);
            });

            // Recargar el examen activo para reflejar el progreso importado
            if (window.cloudSync && window.cloudSync.isSignedIn()) {
                window.cloudSync.syncAllLocalToCloud();
            }
            alert('Progreso importado correctamente.');
            if (currentExamFile) {
                loadExam(currentExamFile);
            }
        } catch (e) {
            alert('No se pudo leer el archivo. Asegúrate de que sea un archivo de progreso válido.');
            console.error(e);
        } finally {
            event.target.value = '';
        }
    };
    reader.readAsText(file);
}

function renderQuestion() {
    if (questions.length === 0) return;

    if (currentIndex >= questions.length) {
        showResults();
        return;
    }

    const filtered = getFilteredIndices();
    if (filtered.length === 0) return;

    let pos = filtered.indexOf(currentIndex);
    if (pos === -1) {
        currentIndex = filtered[0];
        pos = 0;
    }

    const q = questions[currentIndex];
    document.getElementById('question-text').innerText = q.question;
    document.getElementById('progress-text').innerText = selectedDomain
        ? `Pregunta ${pos + 1} de ${filtered.length} (P${currentIndex + 1})`
        : `Pregunta ${currentIndex + 1} de ${questions.length}`;
    document.getElementById('progress-bar').style.width = `${((pos + 1) / filtered.length) * 100}%`;

    const optionsContainer = document.getElementById('options-container');
    optionsContainer.innerHTML = '';
    document.getElementById('hint-box').style.display = 'none';
    document.getElementById('explanation-box').style.display = 'none';
    document.getElementById('translation-box').style.display = 'none';
    // Mantener visible el botón "Volver a resultados" mientras se revisa desde la pantalla final.
    document.getElementById('return-results-btn').style.display = reviewingFromResults ? 'inline-block' : 'none';
    document.getElementById('previous-btn').style.display = pos > 0 ? 'inline-block' : 'none';
    document.getElementById('submit-btn').style.display = 'inline-block';
    document.getElementById('next-btn').style.display = 'none';
    selectedOption = Array.isArray(q.correct) ? [] : null;

    // Mostrar el botón "Mostrar Pista 💡" solo si `ayuda_activa` está en true,
    // la pregunta tiene pista cargada, y no estamos en pleno simulacro Jedi sin finalizar.
    const hintBtn = document.getElementById('hint-btn');
    if (hintBtn) {
        const hasHint = Boolean(q.hint && q.hint.trim() !== '');
        const allowHintNow = ayuda_activa && hasHint && (!examMode || examFinished);
        hintBtn.style.display = allowHintNow ? 'inline-block' : 'none';
        hintBtn.innerText = 'Mostrar Pista 💡';
    }

    // Mostrar el botón de traducción solo si esta pregunta tiene versión en inglés
    const hasTranslation = q.question_en || (q.options_en && q.options_en.length > 0);
    const translateBtn = document.getElementById('translate-btn');
    translateBtn.style.display = hasTranslation ? 'inline-block' : 'none';
    translateBtn.innerText = '🌐 Ver en inglés';

    q.options.forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.className = 'option-btn';
        btn.innerText = opt;
        btn.onclick = () => selectOption(idx);
        optionsContainer.appendChild(btn);
    });

    if (userAnswers[currentIndex] !== undefined) {
        if (Array.isArray(q.correct)) {
            selectedOption = Array.isArray(userAnswers[currentIndex])
                ? [...userAnswers[currentIndex]]
                : [];
            if (selectedOption.length > 0) checkAnswer(true);
        } else {
            selectedOption = userAnswers[currentIndex];
            checkAnswer(true);
        }
    } else if (examFinished) {
        // Si el examen ya fue finalizado y la pregunta quedó sin responder,
        // bloquear las opciones y mostrar cuál era la respuesta correcta.
        const buttons = document.querySelectorAll('.option-btn');
        buttons.forEach((btn, idx) => {
            btn.disabled = true;
            const isThisOptionCorrect = Array.isArray(q.correct) ? q.correct.includes(idx) : idx === q.correct;
            if (isThisOptionCorrect) {
                btn.classList.add('correct-ans');
                addOptionBadge(btn, 'Respuesta correcta (Sin responder)', 'badge-correct');
            } else {
                btn.classList.add('wrong-unselected');
            }
        });
        document.getElementById('explanation-text').innerHTML = q.explanation;
        document.getElementById('explanation-box').style.display = 'block';
    }

    updateFlaggedUI();
    updateQuestionActionButtons();
    renderNavPanel();
}

function selectOption(index) {
    if (examFinished || userAnswers[currentIndex] !== undefined) return;

    const isMultipleChoice = Array.isArray(questions[currentIndex].correct);
    if (isMultipleChoice) {
        selectedOption = selectedOption.includes(index)
            ? selectedOption.filter(optionIndex => optionIndex !== index)
            : [...selectedOption, index];
    } else {
        selectedOption = index;
    }

    const buttons = document.querySelectorAll('.option-btn');
    buttons.forEach((btn, idx) => {
        if (isMultipleChoice ? selectedOption.includes(idx) : idx === index) {
            btn.classList.add('selected');
        } else {
            btn.classList.remove('selected');
        }
    });
}

function toggleHint() {
    if (!ayuda_activa) return;
    const hintBox = document.getElementById('hint-box');
    const hintBtn = document.getElementById('hint-btn');
    document.getElementById('hint-text').innerText = questions[currentIndex].hint;
    const willShow = (hintBox.style.display === 'none' || hintBox.style.display === '');
    hintBox.style.display = willShow ? 'block' : 'none';
    if (hintBtn) {
        hintBtn.innerText = willShow ? 'Ocultar Pista 💡' : 'Mostrar Pista 💡';
    }
}

// Muestra/oculta el recuadro con la versión en inglés (solo lectura) de la pregunta y sus opciones.
function toggleTranslation() {
    const box = document.getElementById('translation-box');
    const q = questions[currentIndex];
    const isHidden = box.style.display === 'none' || box.style.display === '';

    if (isHidden) {
        document.getElementById('translation-question').innerText = q.question_en || '';
        const list = document.getElementById('translation-options');
        list.innerHTML = (q.options_en || [])
            .map(opt => `<li>${opt}</li>`)
            .join('');
        box.style.display = 'block';
        document.getElementById('translate-btn').innerText = '🌐 Ocultar inglés';
    } else {
        box.style.display = 'none';
        document.getElementById('translate-btn').innerText = '🌐 Ver en inglés';
    }
}

// Agrega una etiqueta (badge) arriba del texto de una opción al revisarla,
// indicando su estado: correcta, tu seleccion correcta, o tu respuesta incorrecta.
function addOptionBadge(btn, text, cssClass) {
    // Evitar duplicar el badge si checkAnswer se ejecuta mas de una vez.
    const existing = btn.querySelector('.option-badge');
    if (existing) existing.remove();

    const badge = document.createElement('span');
    badge.className = `option-badge ${cssClass}`;
    badge.innerText = text;
    btn.insertBefore(badge, btn.firstChild);
    btn.classList.add('has-badge');
}

function checkAnswer(isRestored = false) {
    if (examFinished && !isRestored) return;

    const isMultipleChoice = Array.isArray(questions[currentIndex].correct);
    const hasSelection = isMultipleChoice ? selectedOption.length > 0 : selectedOption !== null;

    if (!hasSelection && !isRestored) {
        alert("Por favor selecciona una opción antes de continuar.");
        return;
    }

    const q = questions[currentIndex];
    if (isMultipleChoice && selectedOption.length !== q.correct.length && !isRestored) {
        alert(`Debes seleccionar exactamente ${q.correct.length} opciones.`);
        return;
    }

    const buttons = document.querySelectorAll('.option-btn');
    const selectedOptions = isMultipleChoice ? selectedOption : [selectedOption];

    if (!isRestored) {
        userAnswers[currentIndex] = isMultipleChoice ? [...selectedOption] : selectedOption;
        saveProgress();
    }

    buttons.forEach((btn, idx) => {
        btn.disabled = true;

        // En modo Jedi, mientras el examen NO ha terminado, no se revela acierto/error:
        // solo se marca la opción elegida. Al terminar (ver veredicto) sí se revela al revisar.
        if (examMode && !examFinished) {
            if (selectedOptions.includes(idx)) {
                btn.classList.add('selected');
            }
            return;
        }

        // Evalúa respuestas únicas o múltiples (arreglos)
        const isThisOptionCorrect = Array.isArray(q.correct) ? q.correct.includes(idx) : idx === q.correct;
        const wasSelected = selectedOptions.includes(idx);

        if (isThisOptionCorrect) {
            btn.classList.add('correct-ans');
            // Distingue si el usuario eligió esta correcta o no la marcó.
            addOptionBadge(btn, wasSelected ? 'Tu selección es correcta' : 'Respuesta correcta', 'badge-correct');
        } else if (wasSelected) {
            btn.classList.add('incorrect-ans');
            addOptionBadge(btn, 'Tu respuesta es incorrecta', 'badge-incorrect');
        } else {
            // Opción incorrecta que el usuario NO eligió: se marca tenue para
            // dejar claro que tampoco correspondía (útil en preguntas de 2 o 3).
            btn.classList.add('wrong-unselected');
        }
    });

    // Muestra la explicación en Padawan siempre, y en Jedi solo una vez terminado el examen.
    if (!examMode || examFinished) {
        document.getElementById('explanation-text').innerHTML = q.explanation;
        document.getElementById('explanation-box').style.display = 'block';
    }

    // Refresca el resto de botones (Siguiente, Modificar respuesta, Finalizar, Ver puntaje)
    updateQuestionActionButtons();

    renderNavPanel();

    // Al confirmar, volver arriba para ver la pregunta y el resultado (útil en móvil).
    // Solo cuando el usuario confirma de verdad, no al restaurar el progreso guardado.
    if (!isRestored) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

// Permite modificar una respuesta ya confirmada (como en el examen real de AWS,
// donde puedes volver atrás y cambiar tu elección antes de finalizar).
// Una vez finalizado el examen (examFinished = true), NO se permite modificar ninguna respuesta.
function modifyAnswer() {
    if (examFinished || userAnswers[currentIndex] === undefined) return;
    delete userAnswers[currentIndex];
    saveProgress();
    renderQuestion();
}

function nextQuestion() {
    const filtered = getFilteredIndices();
    const pos = filtered.indexOf(currentIndex);
    if (pos === -1 || pos >= filtered.length - 1) return;
    currentIndex = filtered[pos + 1];
    saveProgress();
    renderQuestion();
}

function previousQuestion() {
    const filtered = getFilteredIndices();
    const pos = filtered.indexOf(currentIndex);
    if (pos <= 0) return;

    currentIndex = filtered[pos - 1];
    saveProgress();
    renderQuestion();
}

function toggleFlag() {
    if (examFinished) return;
    if (flaggedQuestions.includes(currentIndex)) {
        flaggedQuestions = flaggedQuestions.filter(idx => idx !== currentIndex);
    } else {
        flaggedQuestions.push(currentIndex);
    }
    saveProgress();
    updateFlaggedUI();
    updateQuestionActionButtons();
    renderNavPanel();
}

function updateQuestionActionButtons() {
    const filtered = getFilteredIndices();
    const pos = filtered.indexOf(currentIndex);
    const hasConfirmedAnswer = userAnswers[currentIndex] !== undefined;
    const isFlagged = flaggedQuestions.includes(currentIndex);
    const isLastQuestion = filtered.length > 0 && pos === filtered.length - 1;
    const canAdvance = hasConfirmedAnswer || isFlagged;

    // Botón "Marcar para revisar": solo disponible mientras el examen no haya finalizado
    const flagBtn = document.getElementById('flag-btn');
    if (flagBtn) {
        flagBtn.style.display = examFinished ? 'none' : 'inline-block';
    }

    // Botón "Confirmar Respuesta": visible mientras el examen no haya finalizado y la pregunta no esté respondida
    document.getElementById('submit-btn').style.display = (!examFinished && !hasConfirmedAnswer) ? 'inline-block' : 'none';

    // Botón "Siguiente": solo si no estamos en la última pregunta y ya se respondió/marcó (o el examen ya finalizó)
    const showNext = !isLastQuestion && (canAdvance || examFinished);
    document.getElementById('next-btn').style.display = showNext ? 'inline-block' : 'none';

    // Botón "Modificar respuesta": SOLO en modo Jedi y ANTES de finalizar el examen.
    // Una vez que se le da a Finalizar (examFinished = true), no se puede modificar ninguna respuesta.
    const canModify = examMode && !examFinished && hasConfirmedAnswer;
    document.getElementById('modify-btn').style.display = canModify ? 'inline-block' : 'none';

    // Botón "Finalizar": aparece antes de finalizar el examen cuando se llega al final
    // (última pregunta respondida o marcada) o cuando ya están todas las preguntas respondidas.
    const lastFilteredIdx = filtered.length > 0 ? filtered[filtered.length - 1] : -1;
    const lastQuestionHandled = lastFilteredIdx >= 0 && (
        userAnswers[lastFilteredIdx] !== undefined || flaggedQuestions.includes(lastFilteredIdx)
    );
    const allAnswered = filtered.length > 0 && filtered.every(idx => userAnswers[idx] !== undefined);
    const showFinish = !examFinished && ((isLastQuestion && canAdvance) || lastQuestionHandled || allAnswered);
    const finishBtn = document.getElementById('finish-btn');
    if (finishBtn) {
        finishBtn.style.display = showFinish ? 'inline-block' : 'none';
    }

    // Botón "Ver puntaje": SOLO aparece una vez que el examen ya fue finalizado.
    document.getElementById('score-btn').style.display = examFinished ? 'inline-block' : 'none';
}

// Finaliza el examen: valida si quedaron preguntas sin responder o marcadas para revisar,
// bloquea la modificación de respuestas (examFinished = true) y muestra el puntaje final.
function finishExam() {
    if (examFinished) {
        showResults(true);
        return;
    }

    const unansweredIndices = questions
        .map((_, idx) => idx)
        .filter(idx => userAnswers[idx] === undefined);
    const flaggedIndices = [...flaggedQuestions].sort((a, b) => a - b);

    if (unansweredIndices.length > 0 || flaggedIndices.length > 0) {
        const warnings = [];
        if (unansweredIndices.length > 0) {
            const list = unansweredIndices.slice(0, 10).map(i => `P${i + 1}`).join(', ')
                + (unansweredIndices.length > 10 ? '...' : '');
            warnings.push(`• ${unansweredIndices.length} pregunta(s) sin responder (${list}).`);
        }
        if (flaggedIndices.length > 0) {
            const list = flaggedIndices.slice(0, 10).map(i => `P${i + 1}`).join(', ')
                + (flaggedIndices.length > 10 ? '...' : '');
            warnings.push(`• ${flaggedIndices.length} pregunta(s) marcada(s) para revisar (${list}).`);
        }

        const confirmFinish = confirm(
            `⚠️ Atención antes de finalizar:\n\n` +
            `${warnings.join('\n')}\n\n` +
            `Una vez finalizado el examen NO podrás modificar las respuestas.\n\n` +
            `¿Deseas finalizar el examen de todos modos?\n` +
            `(Pulsa "Cancelar" para ir a revisar las preguntas pendientes).`
        );

        if (!confirmFinish) {
            const firstPending = unansweredIndices.length > 0 ? unansweredIndices[0] : flaggedIndices[0];
            goToQuestion(firstPending);
            return;
        }
    } else {
        const confirmFinish = confirm(
            `¿Deseas finalizar el examen?\n\nUna vez finalizado no podrás modificar tus respuestas.`
        );
        if (!confirmFinish) return;
    }

    examFinished = true;
    saveProgress();
    showResults(true);
}

function updateFlaggedUI() {
    const flagBtn = document.getElementById('flag-btn');
    const flaggedTags = document.getElementById('flagged-tags');

    if (flaggedQuestions.includes(currentIndex)) {
        flagBtn.innerText = "🚩 Marcada (Desmarcar)";
    } else {
        flagBtn.innerText = "🔖 Marcar para revisar";
    }

    if (flaggedQuestions.length === 0) {
        flaggedTags.innerHTML = "Ninguna";
    } else {
        flaggedTags.innerHTML = flaggedQuestions
            .sort((a, b) => a - b)
            .map(idx => `<button class="flag-tag" onclick="goToQuestion(${idx})">P${idx + 1}</button>`)
            .join(' ');
    }
}

function goToQuestion(index) {
    if (selectedDomain && !getFilteredIndices().includes(index)) {
        selectedDomain = '';
        syncDomainSelectorUI();
    }
    if (document.getElementById('results-body').style.display === 'block') {
        // Venimos de la pantalla de resultados: entrar en modo revisión
        // para que quede disponible el botón "Volver a resultados".
        reviewingFromResults = true;
        document.getElementById('results-body').style.display = 'none';
        document.getElementById('quiz-body').style.display = 'block';
    }
    currentIndex = index;
    saveProgress();
    renderQuestion();

    if (window.matchMedia('(max-width: 1024px)').matches) {
        const panel = document.getElementById('nav-panel');
        const toggleBtn = document.getElementById('nav-toggle-btn');
        if (panel && !panel.classList.contains('is-collapsed')) {
            panel.classList.add('is-collapsed');
            if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

function renderNavPanel() {
    const navGrid = document.getElementById('nav-grid');
    const navSummary = document.getElementById('nav-summary');
    if (!navGrid) return;

    if (questions.length === 0) {
        navGrid.innerHTML = '';
        navSummary.innerText = '0 de 0 respondidas';
        return;
    }

    const filtered = getFilteredIndices();
    const answeredCount = filtered.filter(idx => userAnswers[idx] !== undefined).length;
    navSummary.innerText = selectedDomain
        ? `${answeredCount} de ${filtered.length} respondidas (dominio)`
        : `${answeredCount} de ${questions.length} respondidas`;

    navGrid.innerHTML = filtered.map((index) => {
        const question = questions[index];
        const classes = ['nav-item'];
        const isAnswered = userAnswers[index] !== undefined;

        if (examFinished) {
            classes.push(isAnswered && isAnswerCorrect(question, userAnswers[index]) ? 'correct' : 'incorrect');
        } else if (flaggedQuestions.includes(index)) {
            classes.push('flagged');
        } else if (isAnswered) {
            // En modo Jedi, mientras el examen no ha terminado, color neutro (sin revelar).
            // Al terminar (veredicto) sí se muestra correcto/incorrecto como en Padawan.
            if (examMode && !examFinished) {
                classes.push('answered-neutral');
            } else {
                classes.push(isAnswerCorrect(question, userAnswers[index]) ? 'correct' : 'incorrect');
            }
        }

        if (index === currentIndex) classes.push('current');
        return `<button class="${classes.join(' ')}" onclick="goToQuestion(${index})">P${index + 1}</button>`;
    }).join('');
}

function resetProgress() {
    if (!currentExamFile) return;
    const examName = getExamLabel(currentExamFile);
    if (confirm(`¿Reiniciar el examen "${examName}"?\n\nSe borrará solo tu avance y marcas de ESTE examen. Los demás exámenes no se tocan.`)) {
        localStorage.removeItem(storageKey('current_index'));
        localStorage.removeItem(storageKey('answers'));
        localStorage.removeItem(storageKey('flags'));
        localStorage.removeItem(storageKey('exam_finished'));
        const filtered = getFilteredIndices();
        currentIndex = filtered.length > 0 ? filtered[0] : 0;
        userAnswers = {};
        flaggedQuestions = [];
        reviewingFromResults = false;
        examFinished = false;
        saveProgress({ immediate: true });
        document.getElementById('results-body').style.display = 'none';
        document.getElementById('quiz-body').style.display = 'block';
        document.getElementById('return-results-btn').style.display = 'none';
        renderQuestion();
        if (typeof window.closeMenuDrawer === 'function') {
            window.closeMenuDrawer();
        }
    }
}

function isAnswerCorrect(question, answer) {
    if (Array.isArray(question.correct)) {
        return Array.isArray(answer)
            && question.correct.length === answer.length
            && question.correct.every(optionIndex => answer.includes(optionIndex));
    }

    return answer === question.correct;
}

function getIncorrectQuestions() {
    return questions
        .map((question, index) => ({ question, index }))
        .filter(({ question, index }) =>
            userAnswers[index] === undefined || !isAnswerCorrect(question, userAnswers[index])
        );
}

// Devuelve solo la(s) letra(s) seleccionada(s) por el usuario (ej. "D" o "B y E").
function formatUserSelectionLetters(answer) {
    if (answer === undefined || answer === null) return 'Sin responder';
    const indices = (Array.isArray(answer) ? [...answer] : [answer]).sort((a, b) => a - b);
    if (indices.length === 0) return 'Sin responder';
    const letters = indices.map(idx => String.fromCharCode(65 + idx));
    if (letters.length === 1) return letters[0];
    if (letters.length === 2) return `${letters[0]} y ${letters[1]}`;
    return `${letters.slice(0, -1).join(', ')} y ${letters[letters.length - 1]}`;
}

// Devuelve el texto completo de la(s) opción(es) seleccionada(s) por el usuario.
function formatUserSelectionText(question, answer) {
    if (answer === undefined || answer === null) return null;
    const indices = (Array.isArray(answer) ? [...answer] : [answer]).sort((a, b) => a - b);
    if (indices.length === 0) return null;
    return indices
        .map(idx => (question.options && question.options[idx]) ? question.options[idx] : `Opción ${String.fromCharCode(65 + idx)}`)
        .join(' · ');
}

function reviewIncorrectQuestion(index) {
    if (selectedDomain && !getFilteredIndices().includes(index)) {
        selectedDomain = '';
        syncDomainSelectorUI();
    }
    reviewingFromResults = true;
    document.getElementById('results-body').style.display = 'none';
    document.getElementById('quiz-body').style.display = 'block';
    document.getElementById('return-results-btn').style.display = 'inline-block';
    currentIndex = index;
    saveProgress();
    renderQuestion();

    if (window.matchMedia('(max-width: 1024px)').matches) {
        const panel = document.getElementById('nav-panel');
        const toggleBtn = document.getElementById('nav-toggle-btn');
        if (panel && !panel.classList.contains('is-collapsed')) {
            panel.classList.add('is-collapsed');
            if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

// Calcula estadísticas de aciertos/errores agrupadas por theme.
// Devuelve null si ninguna pregunta tiene theme (para no mostrar nada).
function getThemeStats() {
    const hasThemes = questions.some(q => q.theme && q.theme.trim() !== '');
    if (!hasThemes) return null;

    const stats = {};
    questions.forEach((question, index) => {
        const theme = (question.theme && question.theme.trim()) ? question.theme.trim() : 'Sin categoría';
        if (!stats[theme]) {
            stats[theme] = { total: 0, correct: 0, incorrect: 0, answered: 0 };
        }
        stats[theme].total++;
        if (userAnswers[index] !== undefined) {
            stats[theme].answered++;
            if (isAnswerCorrect(question, userAnswers[index])) {
                stats[theme].correct++;
            } else {
                stats[theme].incorrect++;
            }
        }
    });

    return stats;
}

function buildThemeSummaryHtml() {
    const stats = getThemeStats();
    if (!stats) return '';

    const rows = Object.keys(stats)
        .sort(compareDomains)
        .map(theme => {
            const s = stats[theme];
            const percent = s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0;
            const safeTheme = theme.replace(/'/g, "\\'");
            const displayLabel = formatDomainLabel(theme);
            return `
                <button class="theme-row" onclick="reviewByTheme('${safeTheme}')">
                    <div class="theme-row-head">
                        <span class="theme-name">${displayLabel}</span>
                        <span class="theme-percent">${percent}%</span>
                    </div>
                    <div class="theme-bar"><div class="theme-bar-fill" style="width:${percent}%"></div></div>
                    <div class="theme-detail">✅ ${s.correct} correctas · ❌ ${s.incorrect} incorrectas · de ${s.total} preguntas</div>
                </button>
            `;
        }).join('');

    return `
        <h3>Resultado por categoría</h3>
        <p>Haz clic en una categoría para revisar sus preguntas.</p>
        <div class="theme-list">${rows}</div>
    `;
}

// Muestra las preguntas de un theme concreto, con su estado, para revisarlas.
function reviewByTheme(theme) {
    const items = questions
        .map((question, index) => ({ question, index }))
        .filter(({ question }) => {
            const t = (question.theme && question.theme.trim()) ? question.theme.trim() : 'Sin categoría';
            return t === theme;
        });

    const list = items.map(({ question, index }) => {
        const answered = userAnswers[index] !== undefined;
        const correct = answered && isAnswerCorrect(question, userAnswers[index]);
        const icon = !answered ? '⬜' : (correct ? '✅' : '❌');
        const cls = !answered ? 'theme-q-pending' : (correct ? 'theme-q-correct' : 'theme-q-incorrect');
        const selectedText = (answered && !correct) ? formatUserSelectionText(question, userAnswers[index]) : null;
        const selectedLetters = (answered && !correct) ? formatUserSelectionLetters(userAnswers[index]) : '';
        const correctText = formatUserSelectionText(question, question.correct);
        const correctLetters = formatUserSelectionLetters(question.correct);
        const choiceHtml = selectedText
            ? `<div class="wrong-question-choice">👉 <strong>Tu respuesta (${selectedLetters}):</strong> ${selectedText}</div>`
            : (!answered ? `<div class="wrong-question-choice">⚪ <strong>Sin responder</strong></div>` : '');
        const correctLabel = Array.isArray(question.correct) && question.correct.length > 1 ? 'Correctas' : 'Correcta';
        const correctHtml = correctText
            ? `<div class="correct-question-choice">✅ <strong>${correctLabel} (${correctLetters}):</strong> ${correctText}</div>`
            : '';
        return `
            <button class="theme-q-btn ${cls}" onclick="reviewIncorrectQuestion(${index})">
                <div class="wrong-question-title">${icon} Pregunta ${index + 1}: ${question.question}</div>
                ${choiceHtml}
                ${correctHtml}
            </button>
        `;
    }).join('');

    document.getElementById('quiz-body').style.display = 'none';
    document.getElementById('return-results-btn').style.display = 'none';
    const resultsBody = document.getElementById('results-body');
    resultsBody.style.display = 'block';
    resultsBody.innerHTML = `
        <h2>Categoría: ${formatDomainLabel(theme)}</h2>
        <div class="results-list">${list}</div>
        <button class="btn btn-secondary" onclick="showResults()">⬅️ Volver a resultados</button>
    `;
}

function returnToResults() {
    reviewingFromResults = false;
    document.getElementById('quiz-body').style.display = 'none';
    document.getElementById('return-results-btn').style.display = 'none';
    showResults();
}

function showResults(skipFlaggedPrompt = false) {
    reviewingFromResults = false;
    // Al llegar al veredicto final, el examen queda finalizado y bloqueado.
    examFinished = true;
    saveProgress();
    document.getElementById('return-results-btn').style.display = 'none';
    let correctCount = 0;
    questions.forEach((q, idx) => {
        if (isAnswerCorrect(q, userAnswers[idx])) correctCount++;
    });

    const scorePercent = Math.round((correctCount / questions.length) * 100);
    if (!skipFlaggedPrompt && flaggedQuestions.length > 0) {
        const reviewFlagged = confirm(
            `Tienes ${flaggedQuestions.length} pregunta(s) marcada(s) para revisar. ¿Quieres revisarlas ahora?`
        );

        if (reviewFlagged) {
            goToQuestion([...flaggedQuestions].sort((a, b) => a - b)[0]);
            return;
        }
    }

    const incorrectQuestions = getIncorrectQuestions();
    const quickSummary = incorrectQuestions
        .map(({ index }) => `${index + 1} ${formatUserSelectionLetters(userAnswers[index])}`)
        .join(', ');
    const incorrectList = incorrectQuestions.length === 0
        ? '<p>✅ No tienes respuestas incorrectas.</p>'
        : `
            <h3>Preguntas para revisar</h3>
            <p>Haz clic en una pregunta para volver a verla con su explicación.</p>
            <p class="wrong-summary-line"><strong>Resumen rápido:</strong> <code>${quickSummary}</code></p>
            <div class="results-list">
                ${incorrectQuestions.map(({ question, index }) => {
                    const isUnanswered = userAnswers[index] === undefined;
                    const prefix = isUnanswered ? '⚪ (Sin responder)' : '❌';
                    const selectedText = formatUserSelectionText(question, userAnswers[index]);
                    const selectedLetters = formatUserSelectionLetters(userAnswers[index]);
                    const correctText = formatUserSelectionText(question, question.correct);
                    const correctLetters = formatUserSelectionLetters(question.correct);
                    const choiceHtml = selectedText
                        ? `<div class="wrong-question-choice">👉 <strong>Tu respuesta (${selectedLetters}):</strong> ${selectedText}</div>`
                        : `<div class="wrong-question-choice">⚪ <strong>Sin responder</strong></div>`;
                    const correctLabel = Array.isArray(question.correct) && question.correct.length > 1 ? 'Correctas' : 'Correcta';
                    const correctHtml = correctText
                        ? `<div class="correct-question-choice">✅ <strong>${correctLabel} (${correctLetters}):</strong> ${correctText}</div>`
                        : '';
                    return `
                        <button class="wrong-question-btn" onclick="reviewIncorrectQuestion(${index})">
                            <div class="wrong-question-title">${prefix} Pregunta ${index + 1}: ${question.question}</div>
                            ${choiceHtml}
                            ${correctHtml}
                        </button>
                    `;
                }).join('')}
            </div>
        `;

    document.getElementById('quiz-body').style.display = 'none';
    document.getElementById('results-body').style.display = 'block';
    const themeSummary = buildThemeSummaryHtml();

    const passPercent = (currentCert && currentCert.passPercent) ? currentCert.passPercent : 70;
    const certCode = (currentCert && currentCert.code) ? ` ${currentCert.code}` : '';

    document.getElementById('results-body').innerHTML = `
        <h2>🎉 ¡Examen Completado!</h2>
        <p>Puntaje obtenido: <strong>${correctCount} / ${questions.length}</strong> (${scorePercent}% · umbral${certCode}: ${passPercent}%)</p>
        <p>${scorePercent >= passPercent ? '✅ ¡Felicidades! Aprobaste la simulación.' : `⚠️ Necesitas al menos ${passPercent}% para aprobar. Te sugerimos repasar los conceptos e intentarlo de nuevo.`}</p>
        ${themeSummary}
        ${incorrectList}
        <button class="btn btn-primary" onclick="resetProgress()">Intentar de Nuevo 🔄</button>
    `;
}

// Permitir alternar el switch Padawan/Jedi con el teclado (Enter o Espacio).
document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && document.activeElement &&
        document.activeElement.id === 'mode-switch') {
        e.preventDefault();
        toggleExamMode();
    }
});

// Inicializa fallbacks de accesibilidad y cierre ligero para el diálogo de ayuda (<dialog>)
function initHelpDialog() {
    // Fallback para Invoker Commands (command / commandfor) en navegadores sin soporte nativo o modo offline
    if (!('commandForElement' in HTMLButtonElement.prototype)) {
        document.addEventListener('click', (event) => {
            const button = event.composedPath().find((el) => el.matches?.('button[commandfor]'));
            if (!button) return;

            const target = document.getElementById(button.getAttribute('commandfor'));
            const command = button.getAttribute('command');
            if (!target || !(target instanceof HTMLDialogElement)) return;

            if (command === 'show-modal' && !target.open) {
                target.showModal();
            } else if (command === 'close' && target.open) {
                target.close();
            }
        });
    }

    // Fallback para closedby="any" (cierre al hacer clic en el backdrop fuera del contenido)
    if (!('closedBy' in HTMLDialogElement.prototype)) {
        const outside = (e, dialog) => {
            const r = dialog.getBoundingClientRect();
            return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
            let pressedOutside = false;
            dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
            dialog.addEventListener('pointerup', (e) => {
                if (pressedOutside && outside(e, dialog)) dialog.close();
            });
        }
    }
}

// Menú lateral deslizable (Navigation Drawer <dialog> desde la izquierda)
function initMenuDrawer() {
    const drawer = document.getElementById('menu-drawer');
    const openBtn = document.getElementById('menu-open-btn');
    const contextBtn = document.getElementById('active-context-btn');
    const closeBtn = document.getElementById('menu-close-btn');
    if (!drawer || !openBtn || !closeBtn) return;

    const scroller = drawer.querySelector('.Drawer-scroller');
    const sheet = drawer.querySelector('.Drawer-sheet');
    if (!scroller || !sheet) return;

    let hasBeenVisible = false;

    async function openDrawer() {
        if (drawer.open) return;
        hasBeenVisible = false;
        drawer.showModal();

        if (!CSS.supports('scroll-initial-target', 'nearest')) {
            scroller.scrollTo({ left: scroller.scrollWidth, behavior: 'instant' });
            await new Promise((r) =>
                requestAnimationFrame(() => requestAnimationFrame(r))
            );
        }

        scroller.scrollTo({ left: 0, behavior: 'auto' });
    }

    function closeDrawer() {
        if (!drawer.open) return;
        hasBeenVisible = true;
        scroller.scrollTo({ left: scroller.scrollWidth, behavior: 'auto' });
    }

    function onDrawerOpened() {
        hasBeenVisible = true;
        openBtn.setAttribute('aria-expanded', 'true');
    }

    function onDrawerClosed() {
        hasBeenVisible = false;
        if (drawer.open) {
            drawer.close();
        }
        openBtn.setAttribute('aria-expanded', 'false');
    }

    if (!CSS.supports('animation-timeline: scroll()')) {
        scroller.addEventListener('scroll', () => {
            const maxScroll = Math.max(1, sheet.offsetWidth);
            const ratio = 1 - Math.max(0, Math.min(1, scroller.scrollLeft / maxScroll));
            drawer.style.setProperty('--drawer-backdrop', String(ratio));
        }, { passive: true });
    }

    const visibleThreshold = Math.min(0.05, 1 / Math.max(320, window.innerWidth));
    const observer = new IntersectionObserver(
        (entries) => {
            if (!drawer.open) return;
            const entry = entries[entries.length - 1];
            if (entry.intersectionRatio >= visibleThreshold) {
                hasBeenVisible = true;
            }
            if (hasBeenVisible && entry.intersectionRatio < visibleThreshold) {
                onDrawerClosed();
            }
            if (entry.intersectionRatio >= 0.99) {
                onDrawerOpened();
            }
        },
        { root: drawer, threshold: [visibleThreshold, 0.99] }
    );
    observer.observe(sheet);

    openBtn.addEventListener('click', openDrawer);
    if (contextBtn) contextBtn.addEventListener('click', openDrawer);
    closeBtn.addEventListener('click', closeDrawer);

    drawer.addEventListener('click', (event) => {
        if (!sheet.contains(event.target)) closeDrawer();
    });

    drawer.addEventListener('cancel', (event) => {
        if (event.cancelable) {
            event.preventDefault();
            closeDrawer();
        }
    });

    window.openMenuDrawer = openDrawer;
    window.closeMenuDrawer = closeDrawer;
}

// Panel de navegación plegable en tablet/mobile (<= 1024px) y siempre abierto en desktop
function initMobileNavToggle() {
    const panel = document.getElementById('nav-panel');
    const toggleBtn = document.getElementById('nav-toggle-btn');
    if (!panel || !toggleBtn) return;

    const mq = window.matchMedia('(max-width: 1024px)');

    function syncForViewport(isMobile) {
        if (isMobile) {
            panel.classList.add('is-collapsed');
            toggleBtn.setAttribute('aria-expanded', 'false');
        } else {
            panel.classList.remove('is-collapsed');
            toggleBtn.setAttribute('aria-expanded', 'true');
        }
    }

    syncForViewport(mq.matches);
    mq.addEventListener('change', (e) => syncForViewport(e.matches));

    toggleBtn.addEventListener('click', () => {
        if (!mq.matches) return;
        const collapsed = panel.classList.toggle('is-collapsed');
        toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    });
}

// Iniciar aplicación
initHelpDialog();
initMenuDrawer();
initMobileNavToggle();
initApp();
