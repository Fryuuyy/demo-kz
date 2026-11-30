"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity, Bell, Check, ChevronDown, ChevronRight, CircleHelp, Cloud,
  CloudUpload, Coins, FileArchive, FileUp, Filter, Layers3, Link2,
  LoaderCircle, RefreshCw, Search, ShieldCheck, Upload, X
} from "lucide-react";

type Lang = "RU" | "KZ" | "EN";
type MatchFilter = "all" | "faceit" | "premier" | "other";
type UploadTab = "file" | "link";

// iOS Files may hide custom extensions such as .dem/.zst when accept is restrictive.
// Open the full document browser and validate the selected extension in JavaScript.

const translations = {
  RU: {
    matches: "Матчи", analyzed: "матчей разобрано", refresh: "Обновить", upload: "Загрузить демо",
    all: "Все", uploaded: "Загруженные", notUploaded: "Не загружены", faceit: "Faceit",
    premier: "Премьер", other: "Другие", emptyTitle: "Пока нет матчей",
    emptyText: "Загрузи демо CS2 — оно появится здесь после обработки.",
    sheetTitle: "Загрузить демо", choose: "Выберите .dem файл",
    fileHelp: "Выберите файл .dem, .gz, .zst или .bz2. Файл передаётся напрямую на сервер анализа, без Vercel Blob.",
    or: "ИЛИ", faceitLink: "Ссылка на демо Faceit", analyze: "Анализировать",
    linkHelp: "Вставь прямую ссылку на скачивание демо-файла (например, FACEIT CDN). Ссылка на страницу матча не подойдёт.",
    uploadFile: "Загрузить файл", uploading: "Загрузка…", done: "Файл загружен в приватное хранилище.",
    savedNoAnalysis: "Файл сохранён. Анализатор CS2-демо ещё подключается — результаты матча пока не рассчитываются.",
    urlNotReady: "Импорт по ссылке пока не подключён. Используй загрузку файла.",
    invalid: "Поддерживаются .dem, .dem.gz, .dem.zst и .dem.bz2.",
    noFile: "Сначала выбери файл.", failed: "Не удалось загрузить файл.",
    cancel: "Отмена", close: "Закрыть", storage: "Приватное хранилище",
    status: "Все матчи", search: "Поиск матчей", noPassword: "Не загружай архивы с паролем.",
    footer: "CSDEMO · COUNTER-STRIKE DEMO LIBRARY"
  },
  KZ: {
    matches: "Матчтар", analyzed: "талданған матч", refresh: "Жаңарту", upload: "Демо жүктеу",
    all: "Барлығы", uploaded: "Жүктелген", notUploaded: "Жүктелмеген", faceit: "Faceit",
    premier: "Премьер", other: "Басқа", emptyTitle: "Әзірге матчтар жоқ",
    emptyText: "CS2 демосын жүкте — өңдеуден кейін ол осында пайда болады.",
    sheetTitle: "Демо жүктеу", choose: ".dem файлын таңдаңыз",
    fileHelp: ".dem, .gz, .zst немесе .bz2 файлын таңдаңыз. Файл Vercel Blob қолданбай, талдау серверіне тікелей жіберіледі.",
    or: "НЕМЕСЕ", faceitLink: "Faceit демо сілтемесі", analyze: "Талдау",
    linkHelp: "Демо файлының тікелей жүктеу сілтемесін енгізіңіз. Матч бетінің сілтемесі жарамайды.",
    uploadFile: "Файлды жүктеу", uploading: "Жүктелуде…", done: "Файл жабық қоймаға жүктелді.",
    savedNoAnalysis: "Файл сақталды. CS2 демо анализаторы әлі қосылуда — матч нәтижелері есептелмейді.",
    urlNotReady: "Сілтеме арқылы импорт әлі қосылмаған. Файлды жүктеңіз.",
    invalid: "Тек .dem, .dem.gz, .dem.zst және .dem.bz2 форматтары қолдау көрсетіледі.",
    noFile: "Алдымен файл таңдаңыз.", failed: "Файлды жүктеу мүмкін болмады.",
    cancel: "Болдырмау", close: "Жабу", storage: "Жабық қойма",
    status: "Барлық матчтар", search: "Матчтарды іздеу", noPassword: "Құпиясөзбен қорғалған архивтерді жүктемеңіз.",
    footer: "CSDEMO · COUNTER-STRIKE DEMO LIBRARY"
  },
  EN: {
    matches: "Matches", analyzed: "matches analyzed", refresh: "Refresh", upload: "Upload demo",
    all: "All", uploaded: "Uploaded", notUploaded: "Not uploaded", faceit: "Faceit",
    premier: "Premier", other: "Other", emptyTitle: "No matches yet",
    emptyText: "Upload a CS2 demo and it will appear here after processing.",
    sheetTitle: "Upload demo", choose: "Choose a .dem file",
    fileHelp: "Choose a .dem, .gz, .zst or .bz2 file. Files upload directly to the analysis server without Vercel Blob.",
    or: "OR", faceitLink: "Faceit demo link", analyze: "Analyze",
    linkHelp: "Paste a direct demo-file download URL (for example, FACEIT CDN). A match page URL will not work.",
    uploadFile: "Upload file", uploading: "Uploading…", done: "File uploaded to private storage.",
    savedNoAnalysis: "File saved. The CS2 demo analyzer is not connected yet, so match results are not calculated.",
    urlNotReady: "URL import is not connected yet. Please upload the file instead.",
    invalid: "Supported formats: .dem, .dem.gz, .dem.zst and .dem.bz2.",
    noFile: "Choose a file first.", failed: "File upload failed.",
    cancel: "Cancel", close: "Close", storage: "Private storage",
    status: "All matches", search: "Search matches", noPassword: "Do not upload password-protected archives.",
    footer: "CSDEMO · COUNTER-STRIKE DEMO LIBRARY"
  }
};

const filters: MatchFilter[] = ["all", "faceit", "premier", "other"];

export default function Home() {
  const [lang, setLang] = useState<Lang>("RU");
  const [modalOpen, setModalOpen] = useState(false);
  const [tab, setTab] = useState<UploadTab>("file");
  const [filter, setFilter] = useState<MatchFilter>("all");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [notice, setNotice] = useState("");
  const [success, setSuccess] = useState(false);
  const [analysisJobId, setAnalysisJobId] = useState<string | null>(null);
  const [analysisState, setAnalysisState] = useState<string>("");
  const [killEvents, setKillEvents] = useState<Array<{id:number;round:number;tick:number;attacker:string;victim:string;weapon:string;headshot:boolean}>>([]);
  const [matchMeta, setMatchMeta] = useState<{map:string|null;server:string|null;playerCount:number}|null>(null);
  const [headshotRate, setHeadshotRate] = useState<number>(0);
  const [multiKills, setMultiKills] = useState<Array<{round:number;player:string;count:number;type:string}>>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const t = translations[lang];

  useEffect(() => {
    if (!analysisJobId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const response = await fetch("/api/demo/analyze?jobId=" + encodeURIComponent(analysisJobId), { cache: "no-store" });
        const data = await response.json();
        if (stopped) return;
        if (!response.ok) throw new Error(data.error || "Не удалось получить статус анализа.");
        setAnalysisState(data.status || "processing");
        if (data.status === "completed") {
          setKillEvents(Array.isArray(data.result?.kills) ? data.result.kills : []);
          setMatchMeta(data.result?.match || null);
          setHeadshotRate(Number(data.result?.headshotRate || 0));
          setMultiKills(Array.isArray(data.result?.multikills) ? data.result.multikills : []);
          setNotice("Анализ завершён. Найдено убийств: " + (data.result?.killCount ?? 0) + ". Видеоролик пока не создан.");
          return;
        }
        if (data.status === "failed") { setNotice("Ошибка анализа: " + (data.error || "неизвестная ошибка")); return; }
        timer = setTimeout(poll, 3000);
      } catch (error) {
        if (!stopped) { setNotice(error instanceof Error ? error.message : "Ошибка связи с анализатором."); timer = setTimeout(poll, 5000); }
      }
    };
    poll();
    return () => { stopped = true; if (timer) clearTimeout(timer); };
  }, [analysisJobId]);

  const isSupported = (name: string) => /\.(dem|gz|zst|bz2)$/i.test(name);

  const chooseFile = (selected?: File) => {
    if (!selected) return;
    if (!isSupported(selected.name)) {
      setFile(null);
      setNotice(t.invalid);
      setSuccess(false);
      return;
    }
    setFile(selected);
    setNotice("");
    setSuccess(false);
  };

  const startUpload = async () => {
    setNotice("");
    setSuccess(false);
    if (tab === "link") {
      setNotice(t.urlNotReady);
      return;
    }
    if (!file) {
      setNotice(t.noFile);
      return;
    }
    setBusy(true);
    setProgress(0);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const ticketResponse = await fetch("/api/demo/upload-ticket", { method: "POST", cache: "no-store" });
      const ticketData = await ticketResponse.json().catch(() => ({}));
      if (!ticketResponse.ok || !ticketData.ticket || !ticketData.uploadUrl) {
        throw new Error(ticketData.error || "Не удалось подготовить прямую загрузку.");
      }
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", ticketData.uploadUrl);
        xhr.setRequestHeader("Content-Type", "application/octet-stream");
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) setProgress(Math.min(99, Math.round(event.loaded / event.total * 100)));
        };
        xhr.onload = () => {
          let result: { uploadId?: string; error?: string } = {};
          try { result = JSON.parse(xhr.responseText); } catch {}
          if (xhr.status >= 200 && xhr.status < 300 && result.uploadId) {
            (window as Window & { __csdemoUploadId?: string }).__csdemoUploadId = result.uploadId;
            resolve();
          } else reject(new Error(result.error || "Ошибка прямой загрузки: HTTP " + xhr.status));
        };
        xhr.onerror = () => reject(new Error("Соединение с сервером загрузки прервано."));
        xhr.onabort = () => reject(new DOMException("Загрузка отменена.", "AbortError"));
        controller.signal.addEventListener("abort", () => xhr.abort(), { once: true });
        xhr.send(file);
      });
      setProgress(100);
      setSuccess(true);
      setNotice("Файл принят сервером. Запускаю анализ CS2-демо…");
      const uploadId = (window as Window & { __csdemoUploadId?: string }).__csdemoUploadId;
      delete (window as Window & { __csdemoUploadId?: string }).__csdemoUploadId;
      if (!uploadId) throw new Error("Сервер не вернул идентификатор загруженного файла.");
      const analysisResponse = await fetch("/api/demo/analyze", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ uploadId, filename: file.name })
      });
      const analysisData = await analysisResponse.json().catch(() => ({}));
      if (!analysisResponse.ok) throw new Error("Файл сохранён, но анализ не запустился: " + (analysisData.error || analysisResponse.status));
      setAnalysisJobId(analysisData.jobId);
      setAnalysisState(analysisData.status || "queued");
      setNotice("Файл сохранён. Анализ матча запущен — результаты обновляются автоматически.");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        setNotice("Загрузка отменена.");
      } else {
        setNotice(error instanceof Error ? error.message : t.failed);
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const cancelUpload = () => {
    abortRef.current?.abort();
  };

  const resetModal = () => {
    setFile(null);
    setUrl("");
    setNotice("");
    setProgress(0);
    setSuccess(false);
    setAnalysisJobId(null);
    setAnalysisState("");
    setKillEvents([]);
    setMatchMeta(null);
    setHeadshotRate(0);
    setMultiKills([]);
    if (inputRef.current) inputRef.current.value = "";
  };

  const closeModal = () => {
    if (busy) return;
    setModalOpen(false);
    resetModal();
  };

  const formatSize = (bytes: number) => bytes >= 1024 ** 3
    ? (bytes / 1024 ** 3).toFixed(2) + " GB"
    : (bytes / 1024 ** 2).toFixed(1) + " MB";

  const labelFor = (item: MatchFilter) => item === "all" ? t.all : item === "faceit" ? t.faceit : item === "premier" ? t.premier : t.other;

  return (
    <main className="appShell">
      <header className="appHeader">
        <div className="headerBrand">
          <div className="brandIcon"><Activity size={21} strokeWidth={2.8} /></div>
          <span>CSDEMO</span>
        </div>
        <div className="headerActions">
          <button className="iconAction notification" aria-label="Notifications"><Bell size={21}/><i/></button>
          <button className="coinPill" aria-label="Credits"><Coins size={20}/><b>—</b></button>
          <button className="languageButton" onClick={() => setLang(lang === "RU" ? "KZ" : lang === "KZ" ? "EN" : "RU")}>{lang}<ChevronDown size={14}/></button>
        </div>
      </header>

      <section className="matchesHead">
        <div>
          <div className="pageTitle"><Activity size={24}/><h1>{t.matches}</h1></div>
          <p className="matchCount">0 {t.analyzed}</p>
        </div>
        <div className="headButtons">
          <button className="refreshButton" onClick={() => setNotice("")}><RefreshCw size={18}/>{t.refresh}</button>
          <button className="uploadButton" onClick={() => setModalOpen(true)}><Upload size={18}/>{t.upload}</button>
        </div>
      </section>

      <section className="statsBar" aria-label="Match status">
        <div className="statItem activeStat"><Layers3/><b>0</b><span>{t.all}</span></div>
        <div className="statItem"><Cloud/><b className="greenCount">0</b><span>{t.uploaded}</span></div>
        <div className="statItem"><CloudUpload/><b>0</b><span>{t.notUploaded}</span></div>
      </section>

      <nav className="filterBar" aria-label="Match filters">
        {filters.map((item) => <button key={item} className={filter === item ? "filterChip selectedFilter" : "filterChip"} onClick={() => setFilter(item)}>{labelFor(item)} <small>0</small></button>)}
      </nav>

      <section className="emptyMatches">
        <div className="emptyIcon"><FileArchive size={34}/></div>
        <h2>{t.emptyTitle}</h2>
        <p>{t.emptyText}</p>
        <button className="emptyUpload" onClick={() => setModalOpen(true)}><FileUp size={17}/>{t.upload}</button>
      </section>

      <footer className="appFooter">{t.footer}</footer>

      {modalOpen && (
        <div className="modalBackdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}>
          <section className="uploadSheet" role="dialog" aria-modal="true" aria-labelledby="upload-title">
            <div className="sheetHandle"/>
            <button className="sheetClose" onClick={closeModal} aria-label={t.close}><X size={20}/></button>
            <h2 id="upload-title">{t.sheetTitle}</h2>
            <div className="uploadTabs">
              <button className={tab === "file" ? "activeUploadTab" : ""} onClick={() => setTab("file")}><FileUp size={16}/>{t.uploadFile}</button>
              <button className={tab === "link" ? "activeUploadTab" : ""} onClick={() => setTab("link")}><Link2 size={16}/>URL</button>
            </div>
            {tab === "file" ? (
              <>
                <input ref={inputRef} className="nativeFileInput" type="file" onChange={(event) => chooseFile(event.target.files?.[0])}/>
                <button className={"fileDropZone " + (file ? "hasFile" : "")} onClick={() => inputRef.current?.click()} disabled={busy}>
                  <span className="uploadGlyph"><Upload size={27}/></span>
                  <strong>{file ? file.name : t.choose}</strong>
                  {file && <small>{formatSize(file.size)}</small>}
                </button>
                <p className="uploadDescription">{t.fileHelp}</p>
              </>
            ) : (
              <div className="linkPanel">
                <label htmlFor="demo-url">{t.faceitLink}</label>
                <div className="urlRow"><input id="demo-url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://...faceit-cdn..." /><button onClick={() => setNotice(t.urlNotReady)} disabled={!url.trim()}>{t.analyze}</button></div>
                <p>{t.linkHelp}</p>
              </div>
            )}
            {busy && <div className="uploadProgress"><div><span>{t.uploading}</span><b>{progress}%</b></div><div className="progressTrack"><i style={{width: progress + "%"}}/></div></div>}
            {notice && <div className={success ? "uploadNotice successNotice" : "uploadNotice"}>{success ? <Check size={18}/> : <CircleHelp size={18}/>}<span>{notice}</span></div>}
            {analysisJobId && <div className="uploadNotice"><Activity size={18}/><span>Анализатор: {analysisState || "queued"}. Результаты обновляются автоматически.</span></div>}
            {killEvents.length > 0 && <div className="analysisResults"><h3>Результаты анализа CS2</h3>{matchMeta && <div className="analysisSummary"><span>Карта: <b>{matchMeta.map || "не определена"}</b></span><span>Игроков: <b>{matchMeta.playerCount}</b></span><span>Headshot rate: <b>{headshotRate}%</b></span></div>}<h4>Мультикиллы · {multiKills.length}</h4>{multiKills.map((item,index)=><div className="killRow" key={item.round+":"+item.player+":"+index}><b>Раунд {item.round}</b><span>{item.player} · {item.type}</span><small>{item.count} убийств</small></div>)}<h4>Убийства · {killEvents.length}</h4>{killEvents.slice(0, 150).map((event) => <div className="killRow" key={event.id}><b>Раунд {event.round}</b><span>{event.attacker} → {event.victim}</span><small>{event.weapon}{event.headshot ? " · HEADSHOT" : ""} · tick {event.tick}</small></div>)}<p>Данные извлечены из демо. Видео POV, звук и MP4 пока не сгенерированы.</p></div>}
            <div className="sheetBottom">
              <button className="cancelButton" onClick={busy ? cancelUpload : closeModal}>{busy ? "Остановить" : t.cancel}</button>
              <button className="confirmUpload" onClick={startUpload} disabled={busy || (tab === "file" && !file)}>{busy ? <LoaderCircle className="spin" size={19}/> : <Upload size={18}/>} {busy ? t.uploading : t.upload}</button>
            </div>
            <div className="privateHint"><ShieldCheck size={15}/><span>{t.storage} · {t.noPassword}</span></div>
          </section>
        </div>
      )}
    </main>
  );
}
