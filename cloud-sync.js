import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import {
    getAuth,
    GoogleAuthProvider,
    onAuthStateChanged,
    signInWithPopup,
    signOut
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import {
    collection,
    doc,
    getDoc,
    getDocs,
    getFirestore,
    onSnapshot,
    setDoc
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

const firebaseConfig = {
    projectId: 'examenes-aws',
    appId: '1:605181265524:web:faf3260ca30fa5165f7321',
    storageBucket: 'examenes-aws.firebasestorage.app',
    apiKey: 'AIzaSyAr9RIuBh--L_m_pJWWimndIjKcneQVOQk',
    authDomain: 'examenes-aws.firebaseapp.com',
    messagingSenderId: '605181265524',
    measurementId: 'G-KD89JK1XGB'
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let currentUser = null;
let unsubscribeExams = null;
let initialSyncDone = false;
const examWriteTimers = new Map();
let prefsWriteTimer = null;

function examFileToDocId(examFile) {
    return String(examFile).replace(/\//g, '__');
}

function examKey(examFile, suffix) {
    return `aws_exam_${examFile}_${suffix}`;
}

function parseJsonSafe(raw, fallback) {
    if (raw === null || raw === undefined) return fallback;
    try {
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

function getLocalExamState(examFile) {
    const rawIndex = localStorage.getItem(examKey(examFile, 'current_index'));
    const rawAnswers = localStorage.getItem(examKey(examFile, 'answers'));
    const rawFlags = localStorage.getItem(examKey(examFile, 'flags'));
    const rawMode = localStorage.getItem(examKey(examFile, 'exam_mode'));
    const rawFinished = localStorage.getItem(examKey(examFile, 'exam_finished'));
    const rawUpdated = localStorage.getItem(examKey(examFile, 'updated_at'));

    if (
        rawIndex === null &&
        rawAnswers === null &&
        rawFlags === null &&
        rawMode === null &&
        rawFinished === null
    ) {
        return null;
    }

    const parsedIndex = parseInt(rawIndex ?? '0', 10);
    const parsedUpdated = parseInt(rawUpdated ?? '0', 10);
    const answers = parseJsonSafe(rawAnswers, {});
    const flags = parseJsonSafe(rawFlags, []);

    return {
        examFile,
        currentIndex: Number.isFinite(parsedIndex) && parsedIndex >= 0 ? parsedIndex : 0,
        answers: answers && typeof answers === 'object' && !Array.isArray(answers) ? answers : {},
        flags: Array.isArray(flags) ? flags.filter((n) => Number.isInteger(n) && n >= 0) : [],
        examMode: rawMode === 'true',
        examFinished: rawFinished === 'true',
        updatedAt: Number.isFinite(parsedUpdated) && parsedUpdated >= 0 ? parsedUpdated : 0
    };
}

function applyExamStateToLocal(state) {
    if (!state || !state.examFile) return;
    const f = state.examFile;
    localStorage.setItem(examKey(f, 'current_index'), String(state.currentIndex ?? 0));
    localStorage.setItem(examKey(f, 'answers'), JSON.stringify(state.answers ?? {}));
    localStorage.setItem(examKey(f, 'flags'), JSON.stringify(Array.isArray(state.flags) ? state.flags : []));
    localStorage.setItem(examKey(f, 'exam_mode'), String(Boolean(state.examMode)));
    localStorage.setItem(examKey(f, 'exam_finished'), String(Boolean(state.examFinished)));
    localStorage.setItem(examKey(f, 'updated_at'), String(state.updatedAt ?? Date.now()));
}

function getAllLocalExamFiles() {
    const files = new Set();
    const suffixes = ['_current_index', '_answers', '_flags', '_exam_mode', '_exam_finished', '_updated_at'];
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith('aws_exam_')) continue;
        const body = key.slice('aws_exam_'.length);
        for (const suffix of suffixes) {
            if (body.endsWith(suffix)) {
                const examFile = body.slice(0, -suffix.length);
                if (examFile && examFile.endsWith('.json')) {
                    files.add(examFile);
                }
                break;
            }
        }
    }
    return [...files];
}

function getLocalPreferences() {
    const activeCert = localStorage.getItem('aws_active_cert') || '';
    const activeExams = {};
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('aws_active_exam_')) {
            const certId = key.slice('aws_active_exam_'.length);
            const val = localStorage.getItem(key);
            if (certId && val) activeExams[certId] = val;
        }
    }
    const rawUpdated = parseInt(localStorage.getItem('aws_prefs_updated_at') || '0', 10);
    return {
        activeCert,
        activeExams,
        updatedAt: Number.isFinite(rawUpdated) && rawUpdated >= 0 ? rawUpdated : 0
    };
}

function applyPreferencesToLocal(prefs) {
    if (!prefs || typeof prefs !== 'object') return;
    if (typeof prefs.activeCert === 'string' && prefs.activeCert) {
        localStorage.setItem('aws_active_cert', prefs.activeCert);
    }
    if (prefs.activeExams && typeof prefs.activeExams === 'object') {
        Object.entries(prefs.activeExams).forEach(([certId, examFile]) => {
            if (typeof certId === 'string' && typeof examFile === 'string' && examFile) {
                localStorage.setItem(`aws_active_exam_${certId}`, examFile);
            }
        });
    }
    if (typeof prefs.updatedAt === 'number' && prefs.updatedAt > 0) {
        localStorage.setItem('aws_prefs_updated_at', String(prefs.updatedAt));
    }
}

function setSyncStatus(message, state = 'idle') {
    const statusEl = document.getElementById('cloud-sync-status');
    if (statusEl) {
        statusEl.setAttribute('aria-live', state === 'syncing' ? 'off' : 'polite');
        statusEl.textContent = message;
        statusEl.dataset.state = state;
    }
    const dotEl = document.getElementById('menu-sync-dot');
    if (dotEl) {
        dotEl.dataset.state = state;
    }
}

function updateAuthUI(user) {
    const signedOutGroup = document.getElementById('auth-signed-out');
    const signedInGroup = document.getElementById('auth-signed-in');
    const userLabel = document.getElementById('auth-user-label');
    const userAvatar = document.getElementById('auth-user-avatar');

    if (user) {
        if (signedOutGroup) signedOutGroup.hidden = true;
        if (signedInGroup) signedInGroup.hidden = false;
        if (userLabel) {
            userLabel.textContent = user.displayName || user.email || 'Cuenta de Google';
        }
        if (userAvatar) {
            if (user.photoURL) {
                userAvatar.src = user.photoURL;
                userAvatar.hidden = false;
            } else {
                userAvatar.hidden = true;
            }
        }
    } else {
        if (signedOutGroup) signedOutGroup.hidden = false;
        if (signedInGroup) signedInGroup.hidden = true;
        setSyncStatus('Guardado solo en este dispositivo', 'local');
    }
}

async function writeExamToCloud(uid, state) {
    const docId = examFileToDocId(state.examFile);
    const payload = {
        examFile: String(state.examFile).slice(0, 200),
        currentIndex: Math.max(0, Math.min(10000, Math.trunc(state.currentIndex || 0))),
        answers: state.answers && typeof state.answers === 'object' ? state.answers : {},
        flags: Array.isArray(state.flags) ? state.flags : [],
        examMode: Boolean(state.examMode),
        examFinished: Boolean(state.examFinished),
        updatedAt: Math.max(0, Math.trunc(state.updatedAt || Date.now()))
    };
    await setDoc(doc(db, 'users', uid, 'exams', docId), payload);
}

async function writePrefsToCloud(uid, prefs) {
    const payload = {
        updatedAt: Math.max(0, Math.trunc(prefs.updatedAt || Date.now()))
    };
    if (prefs.activeCert) {
        payload.activeCert = String(prefs.activeCert).slice(0, 100);
    }
    if (prefs.activeExams && Object.keys(prefs.activeExams).length > 0) {
        payload.activeExams = prefs.activeExams;
    }
    await setDoc(doc(db, 'users', uid), payload);
}

function answerCount(state) {
    if (!state || !state.answers || typeof state.answers !== 'object') return 0;
    return Object.keys(state.answers).length;
}

async function syncOnSignIn(user) {
    const uid = user.uid;
    initialSyncDone = false;
    setSyncStatus('Sincronizando con la nube...', 'syncing');

    try {
        // 1. Sincronizar preferencias del usuario (/users/{uid})
        const userRef = doc(db, 'users', uid);
        const userSnap = await getDoc(userRef);
        const localPrefs = getLocalPreferences();
        const cloudPrefs = userSnap.exists() ? userSnap.data() : null;

        let prefsChangedLocally = false;
        if (cloudPrefs) {
            const mergedExams = {
                ...(localPrefs.activeExams || {}),
                ...(cloudPrefs.activeExams || {})
            };
            const mergedCert =
                (cloudPrefs.updatedAt || 0) >= (localPrefs.updatedAt || 0)
                    ? (cloudPrefs.activeCert || localPrefs.activeCert)
                    : (localPrefs.activeCert || cloudPrefs.activeCert);

            const mergedPrefs = {
                activeCert: mergedCert,
                activeExams: mergedExams,
                updatedAt: Math.max(cloudPrefs.updatedAt || 0, localPrefs.updatedAt || Date.now())
            };
            applyPreferencesToLocal(mergedPrefs);
            prefsChangedLocally = true;

            if ((localPrefs.updatedAt || 0) > (cloudPrefs.updatedAt || 0)) {
                await writePrefsToCloud(uid, mergedPrefs);
            }
        } else if (localPrefs.activeCert || Object.keys(localPrefs.activeExams).length > 0) {
            localPrefs.updatedAt = localPrefs.updatedAt || Date.now();
            localStorage.setItem('aws_prefs_updated_at', String(localPrefs.updatedAt));
            await writePrefsToCloud(uid, localPrefs);
        }

        // 2. Sincronizar todos los exámenes (/users/{uid}/exams)
        const examsSnap = await getDocs(collection(db, 'users', uid, 'exams'));
        const cloudMap = new Map();
        examsSnap.forEach((docSnap) => {
            const data = docSnap.data();
            if (data && typeof data.examFile === 'string') {
                cloudMap.set(data.examFile, data);
            }
        });

        const localFiles = getAllLocalExamFiles();
        const allFiles = new Set([...cloudMap.keys(), ...localFiles]);
        const uploads = [];
        let localUpdatedFromCloud = false;

        for (const examFile of allFiles) {
            const cloudState = cloudMap.get(examFile) || null;
            const localState = getLocalExamState(examFile);

            if (cloudState && !localState) {
                applyExamStateToLocal(cloudState);
                localUpdatedFromCloud = true;
            } else if (localState && !cloudState) {
                const toUpload = { ...localState, updatedAt: localState.updatedAt || Date.now() };
                localStorage.setItem(examKey(examFile, 'updated_at'), String(toUpload.updatedAt));
                uploads.push(writeExamToCloud(uid, toUpload));
            } else if (cloudState && localState) {
                const cloudTs = cloudState.updatedAt || 0;
                const localTs = localState.updatedAt || 0;
                if (cloudTs > localTs) {
                    applyExamStateToLocal(cloudState);
                    localUpdatedFromCloud = true;
                } else if (localTs > cloudTs) {
                    uploads.push(writeExamToCloud(uid, localState));
                } else if (answerCount(cloudState) > answerCount(localState)) {
                    applyExamStateToLocal(cloudState);
                    localUpdatedFromCloud = true;
                } else if (answerCount(localState) > answerCount(cloudState)) {
                    const toUpload = { ...localState, updatedAt: Date.now() };
                    localStorage.setItem(examKey(examFile, 'updated_at'), String(toUpload.updatedAt));
                    uploads.push(writeExamToCloud(uid, toUpload));
                }
            }
        }

        if (uploads.length > 0) {
            await Promise.all(uploads);
        }

        initialSyncDone = true;
        setSyncStatus('Sincronizado en la nube', 'synced');

        if ((localUpdatedFromCloud || prefsChangedLocally) && typeof window.onCloudProgressSynced === 'function') {
            window.onCloudProgressSynced({ prefsChanged: prefsChangedLocally });
        }

        // 3. Escuchar cambios remotos en tiempo real desde otros dispositivos
        if (unsubscribeExams) unsubscribeExams();
        unsubscribeExams = onSnapshot(
            collection(db, 'users', uid, 'exams'),
            (snapshot) => {
                if (!initialSyncDone || snapshot.metadata.hasPendingWrites) return;
                let remoteChanged = false;
                snapshot.docChanges().forEach((change) => {
                    if (change.type !== 'added' && change.type !== 'modified') return;
                    const remoteState = change.doc.data();
                    if (!remoteState || !remoteState.examFile) return;
                    const localState = getLocalExamState(remoteState.examFile);
                    const localTs = localState?.updatedAt || 0;
                    const remoteTs = remoteState.updatedAt || 0;
                    if (!localState || remoteTs > localTs) {
                        applyExamStateToLocal(remoteState);
                        remoteChanged = true;
                    }
                });
                if (remoteChanged) {
                    setSyncStatus('Sincronizado en la nube', 'synced');
                    if (typeof window.onCloudProgressSynced === 'function') {
                        window.onCloudProgressSynced({ prefsChanged: false });
                    }
                }
            },
            (err) => {
                console.error('Error en suscripción de Firestore:', err);
            }
        );
    } catch (error) {
        console.error('Error sincronizando con Firestore:', error);
        setSyncStatus('Sin conexión con la nube (guardado local)', 'error');
    }
}

function saveExamProgress(examFile, state, options = {}) {
    if (!currentUser || !examFile) return;
    const uid = currentUser.uid;
    const payload = { ...state, examFile };

    const existingTimer = examWriteTimers.get(examFile);
    if (existingTimer) clearTimeout(existingTimer);

    const flush = async () => {
        examWriteTimers.delete(examFile);
        if (!currentUser || currentUser.uid !== uid) return;
        setSyncStatus('Guardando en la nube...', 'syncing');
        try {
            await writeExamToCloud(uid, payload);
            setSyncStatus('Sincronizado en la nube', 'synced');
        } catch (err) {
            console.error('Error guardando progreso en Firestore:', err);
            setSyncStatus('Error al guardar en la nube (guardado local)', 'error');
        }
    };

    if (options.immediate) {
        flush();
    } else {
        examWriteTimers.set(examFile, setTimeout(flush, 400));
    }
}

function savePreferences(activeCert, activeExams) {
    if (!currentUser) return;
    const uid = currentUser.uid;
    const updatedAt = Date.now();
    localStorage.setItem('aws_prefs_updated_at', String(updatedAt));

    if (prefsWriteTimer) clearTimeout(prefsWriteTimer);
    prefsWriteTimer = setTimeout(async () => {
        prefsWriteTimer = null;
        if (!currentUser || currentUser.uid !== uid) return;
        try {
            await writePrefsToCloud(uid, { activeCert, activeExams, updatedAt });
        } catch (err) {
            console.error('Error guardando preferencias en Firestore:', err);
        }
    }, 500);
}

async function syncAllLocalToCloud() {
    if (!currentUser) return;
    const uid = currentUser.uid;
    setSyncStatus('Subiendo progreso importado...', 'syncing');
    try {
        const localFiles = getAllLocalExamFiles();
        const now = Date.now();
        await Promise.all(
            localFiles.map((examFile) => {
                const state = getLocalExamState(examFile);
                if (!state) return Promise.resolve();
                const updated = { ...state, updatedAt: now };
                localStorage.setItem(examKey(examFile, 'updated_at'), String(now));
                return writeExamToCloud(uid, updated);
            })
        );
        setSyncStatus('Sincronizado en la nube', 'synced');
    } catch (err) {
        console.error('Error subiendo progreso importado:', err);
        setSyncStatus('Error al subir a la nube (guardado local)', 'error');
    }
}

async function handleSignInWithGoogle() {
    try {
        setSyncStatus('Abriendo inicio de sesión...', 'syncing');
        await signInWithPopup(auth, googleProvider);
    } catch (error) {
        console.error('Error iniciando sesión con Google:', error);
        if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') {
            setSyncStatus('Guardado solo en este dispositivo', 'local');
        } else if (error.code === 'auth/popup-blocked') {
            setSyncStatus('Permite ventanas emergentes para iniciar sesión', 'error');
        } else if (error.code === 'auth/unauthorized-domain') {
            setSyncStatus('Dominio no autorizado en Firebase Auth', 'error');
        } else {
            setSyncStatus('No se pudo iniciar sesión con Google', 'error');
        }
    }
}

async function handleSignOut() {
    try {
        if (unsubscribeExams) {
            unsubscribeExams();
            unsubscribeExams = null;
        }
        await signOut(auth);
    } catch (error) {
        console.error('Error cerrando sesión:', error);
    }
}

onAuthStateChanged(auth, (user) => {
    currentUser = user;
    updateAuthUI(user);
    if (user) {
        syncOnSignIn(user);
    } else {
        initialSyncDone = false;
        if (unsubscribeExams) {
            unsubscribeExams();
            unsubscribeExams = null;
        }
    }
});

window.cloudSync = {
    signInWithGoogle: handleSignInWithGoogle,
    signOut: handleSignOut,
    saveExamProgress,
    savePreferences,
    syncAllLocalToCloud,
    isSignedIn: () => Boolean(currentUser)
};
