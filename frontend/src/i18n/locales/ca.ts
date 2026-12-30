/**
 * Catalan message catalog — the source of truth for every translation key.
 *
 * Key convention
 * --------------
 * Flat dotted keys grouped by screen area (`common.*`, `nav.*`, …). The key
 * itself never reaches the UI: `translate()` resolves it against the active
 * catalog and falls back to Catalan, then to the raw key. `{name}` placeholders
 * are interpolated from the params object: `t("auth.passwordMin", { min: 8 })`.
 *
 * Adding a key
 * ------------
 * 1. Add it here (this file defines `MessageKey`).
 * 2. Add the same key to `eu.ts` and `ar.ts`; both are typed against
 *    `Record<MessageKey, string>`, so a missing translation fails `tsc`.
 *
 * `translate` vs `useI18n`
 * ------------------------
 * - React components/hooks: `const { t } = useI18n()` so the component
 *   re-renders when the locale changes.
 * - Non-React modules (date helpers, navigation lists): call `translate()`
 *   directly; it always reads the current locale from the shared store.
 */
export const ca = {
  // ── common.* — shared shell, actions and status copy ──────────────────────
  "common.appName": "Vidfetch",
  "common.loading": "S’està carregant…",
  "common.loadingShort": "Carregant…",
  "common.skipToContent": "Salta al contingut",
  "common.retry": "Torna-ho a provar",
  "common.reload": "Recarrega",
  "common.signOut": "Tanca la sessió",
  "common.poweredBy": "Powered by yt-dlp",
  "common.notifications": "Notificacions",
  "common.cancel": "Cancel·la",
  "common.close": "Tanca",
  "common.delete": "Elimina",
  "common.save": "Desa",
  "common.create": "Crea",
  "common.apply": "Aplica",
  "common.done": "Fet",
  "common.previous": "Anterior",
  "common.next": "Següent",
  "common.moreActions": "Més accions",
  "common.downloadFile": "Descarrega el fitxer",
  "common.editDetails": "Edita els detalls",
  "common.play": "Reprodueix",
  "common.pause": "Pausa",
  "common.audio": "Àudio",
  "common.images": "Imatges",
  "common.file": "fitxer",
  "common.nameTooLong": "El nom no pot superar els {max} caràcters.",

  // ── nav.* — destinations, route titles and navigation chrome ──────────────
  "nav.main": "Navegació principal",
  "nav.home": "Descarregar",
  "nav.library": "Biblioteca",
  "nav.playlists": "Llistes",
  "nav.settings": "Configuració",
  "nav.help": "Ajuda",
  "nav.admin": "Admin",
  "nav.administration": "Administració",
  "nav.playlist": "Llista",
  "nav.importedPlaylist": "Llista importada",
  "nav.addTracks": "Afegeix cançons",
  "nav.poweredBy": "Funciona amb yt-dlp",

  // ── auth.* — login, registration, pending approval and guards ─────────────
  "auth.signIn": "Inicia sessió",
  "auth.signUp": "Crea un compte",
  "auth.createAccount": "Crea el compte",
  "auth.accessType": "Tipus d’accés",
  "auth.email": "Correu electrònic",
  "auth.password": "Contrasenya",
  "auth.tagline": "El teu descarregador de vídeo i àudio",
  "auth.loginSubtitle":
    "Fes servir el teu correu electrònic i la teva contrasenya per continuar.",
  "auth.emailRequired": "Introdueix el teu correu electrònic.",
  "auth.emailInvalid": "El format del correu electrònic no és vàlid.",
  "auth.passwordRequired": "Introdueix la teva contrasenya.",
  "auth.passwordMin":
    "La contrasenya ha de tenir com a mínim {min} caràcters.",
  "auth.passwordMinHint": "Mínim {min} caràcters.",
  "auth.hidePassword": "Amaga la contrasenya",
  "auth.showPassword": "Mostra la contrasenya",
  "auth.loginFailed":
    "No s’ha pogut completar l’accés. Torna-ho a provar.",
  "auth.pendingNotice":
    "Els comptes nous queden pendents fins que un administrador els aprova. Un cop aprovat, podràs descarregar contingut.",
  "auth.termsNotice":
    "En continuar, acceptes les condicions d’ús i la política de privadesa. Només fem servir el teu compte per identificar-te.",
  "auth.loadingAccount": "Carregant el teu compte…",
  "auth.loadingProfile": "Carregant el perfil…",
  "auth.profileErrorTitle": "No s’ha pogut carregar el teu perfil",
  "auth.serviceError": "El servei no ha respost correctament.",
  "auth.profileErrorBody":
    "Comprova la connexió i torna-ho a provar. Si el problema continua, tanca la sessió i torna a entrar.",
  "auth.notAuthorizedTitle": "Accés no autoritzat",
  "auth.notAuthorizedBody":
    "Aquesta secció només està disponible per a administradors. Si creus que és un error, posa’t en contacte amb l’administrador de l’aplicació.",
  "auth.backHome": "Torna a l’inici",
  "auth.pendingTitle": "Compte pendent d’aprovació",
  "auth.pendingBody":
    "El teu compte s’ha creat correctament, però encara no té accés a les descàrregues. Un administrador l’ha d’aprovar manualment.",
  "auth.pendingRefresh": "Actualitza l’estat",
  "auth.pendingHelp":
    "Si fa temps que esperes, posa’t en contacte amb l’administrador de l’aplicació i indica el correu anterior.",
  "auth.errorInvalidCredentials":
    "El correu o la contrasenya no són correctes.",
  "auth.errorEmailTaken":
    "Ja existeix un compte amb aquest correu electrònic.",
  "auth.errorWeakPassword":
    "La contrasenya és massa feble. Fes servir com a mínim 8 caràcters.",
  "auth.errorInvalidEmail": "L’adreça de correu electrònic no és vàlida.",
  "auth.errorSessionExpired": "La sessió ha caducat. Torna a iniciar sessió.",
  "auth.errorApprovalRequired": "El teu compte encara no està aprovat.",
  "auth.errorAdminRequired":
    "Aquesta acció requereix permisos d’administració.",
  "auth.errorInvalidRequest":
    "Revisa les dades introduïdes i torna-ho a provar.",
  "auth.errorUnexpected": "S’ha produït un error inesperat.",

  // ── settings.* — preferences, appearance, language and security ───────────
  "settings.title": "Preferències",
  "settings.subtitle":
    "Ajusta l’aspecte, l’idioma i la seguretat del teu compte.",
  "settings.appearance": "Aparença",
  "settings.colorMode": "Mode de color",
  "settings.colorModeHelp":
    "«Sistema» segueix la configuració del dispositiu; «Clar» i «Fosc» la sobreescriuen.",
  "settings.themeSystem": "Sistema",
  "settings.themeLight": "Clar",
  "settings.themeDark": "Fosc",
  "settings.showingTheme": "S’està mostrant el tema {theme}.",
  "settings.language": "Idioma",
  "settings.languageLabel": "Llengua de la interfície",
  "settings.languageHelp":
    "Tria la llengua de la interfície. S’aplica immediatament i es desa en aquest navegador.",
  "settings.languageChanged": "Idioma canviat a {language}.",
  "settings.security": "Seguretat",
  "settings.securityBody":
    "Canvia la contrasenya del teu compte. Si un administrador t’ha restablert la contrasenya, substitueix aquí la temporal.",
  "settings.currentPassword": "Contrasenya actual",
  "settings.newPassword": "Contrasenya nova",
  "settings.confirmPassword": "Repeteix la contrasenya nova",
  "settings.passwordHint": "Entre {min} i {max} caràcters.",
  "settings.currentRequired": "Introdueix la contrasenya actual.",
  "settings.newRequired": "Introdueix una contrasenya nova.",
  "settings.newMin":
    "La contrasenya nova ha de tenir com a mínim {min} caràcters.",
  "settings.newMax":
    "La contrasenya nova no pot superar els {max} caràcters.",
  "settings.newSame": "La contrasenya nova ha de ser diferent de l’actual.",
  "settings.confirmRequired": "Repeteix la contrasenya nova.",
  "settings.confirmMismatch": "Les contrasenyes noves no coincideixen.",
  "settings.passwordUpdated": "Contrasenya actualitzada",
  "settings.passwordFailed":
    "No s’ha pogut canviar la contrasenya. Torna-ho a provar.",
  "settings.hideCurrent": "Amaga la contrasenya actual",
  "settings.showCurrent": "Mostra la contrasenya actual",
  "settings.hideNew": "Amaga la contrasenya nova",
  "settings.showNew": "Mostra la contrasenya nova",
  "settings.changing": "Canviant…",
  "settings.changePassword": "Canvia la contrasenya",

  // ── dashboard.* — page-level copy of the Inici screen ─────────────────────
  "dashboard.fetching": "Obtenint informació…",
  "dashboard.infoFailed": "No s’ha pogut obtenir la informació.",
  "dashboard.downloadStarted": "Descàrrega iniciada",
  "dashboard.downloadFailed": "No s’ha pogut iniciar la descàrrega",
  "dashboard.cancelFailed": "No s’ha pogut cancel·lar la descàrrega",
  "dashboard.retryStarted": "Descàrrega reintentada",
  "dashboard.retryFailed": "No s’ha pogut reintentar la descàrrega",
  "dashboard.deleted": "Descàrrega eliminada",
  "dashboard.deleteFailed": "No s’ha pogut eliminar la descàrrega",
  "dashboard.emptyTitle": "Encara no hi ha res per previsualitzar",
  "dashboard.emptyBody":
    "Enganxa una URL de vídeo o de llista de reproducció a dalt per revisar-ne els detalls abans de descarregar.",
  "dashboard.platforms": "Plataformes compatibles",
  "dashboard.platformsHelp":
    "Enganxa un enllaç de qualsevol d’aquestes plataformes, o de qualsevol altre lloc compatible amb yt-dlp, per començar.",
  "dashboard.activeDownloads": "Descàrregues actives",
  "dashboard.noActive": "No hi ha cap descàrrega activa.",
  "dashboard.failedDownloads": "Descàrregues fallides o cancel·lades",
  "dashboard.recentlyFinished": "Acabades fa poc",

  // ── offline.* — connection banner and queued-edit sync ────────────────────
  "offline.syncing": "S’està sincronitzant…",
  "offline.offline": "Sense connexió",
  "offline.offlineCached": "Sense connexió · dades desades",
  "offline.pendingOne": "{count} canvi pendent",
  "offline.pendingMany": "{count} canvis pendents",
  "offline.sync": "Sincronitza",
  "offline.dismiss": "Amaga l’avís",
  "offline.queuedMutation":
    "Desat al dispositiu; es sincronitzarà quan torni la connexió.",
  "offline.queueFull":
    "La cua sense connexió és plena (200 canvis). Connecta’t per sincronitzar els canvis abans d’afegir-ne més.",
  "offline.syncFailed": "No s’han pogut sincronitzar els canvis.",
  "offline.quotaExceeded":
    "No hi ha prou espai al dispositiu per desar aquesta cançó sense connexió.",
  "offline.storageUnavailable":
    "Aquest navegador no permet desar mitjans per a escoltar sense connexió.",
  "offline.saveFailed":
    "No s’ha pogut desar el fitxer per a escoltar sense connexió.",
  "offline.allAction": "Fes-ho disponible sense connexió",
  "offline.allPartial": "Fes-ho disponible ({saved}/{total})",
  "offline.allRunning": "S’estan desant ({saved}/{total})…",
  "offline.allAria": "Fes disponibles sense connexió els elements pendents ({count})",
  "offline.allMissingOne": "Falta descarregar 1 element",
  "offline.allMissingMany": "Falten {count} elements per descarregar",
  "offline.allQuota": "No hi ha prou espai al dispositiu. S’ha aturat la còpia sense connexió.",
  "offline.allFinishedOne": "S’ha desat 1 element per a ús sense connexió",
  "offline.allFinishedMany": "S’han desat {count} elements per a ús sense connexió",
  "offline.allFailedOne": "No s’ha pogut desar 1 element",
  "offline.allFailedMany": "No s’han pogut desar {count} elements",
  "offline.available": "Disponible sense connexió",
  "offline.savingProgress":
    "S’està enviant el fitxer en lots… {percent} %",
  "offline.savingAction":
    "S’està desant per a {action} sense connexió",
  "offline.saveAction": "Desa per a {action} sense connexió",
  "offline.saveFailedTitle":
    "No s’ha pogut desar «{title}» per a {action} sense connexió.",
  "offline.saveFailedGeneric":
    "No s’ha pogut desar el fitxer per a {action} sense connexió.",
  "offline.actionWatch": "veure",
  "offline.actionListen": "escoltar",

  // ── dates.* — relative day labels and formatting ──────────────────────────
  "dates.today": "Avui",
  "dates.yesterday": "Ahir",
  "dates.noDate": "Sense data",

  // ── errors.* — last-resort recovery screens ───────────────────────────────
  "errors.appLoadTitle": "No s’ha pogut carregar l’aplicació",
  "errors.appLoadBody":
    "Hi ha hagut un error inesperat en iniciar Vidfetch. Recarrega la pàgina per tornar-ho a provar.",
  "errors.unknown": "Error desconegut",

  // ── status.* — download and library status names ──────────────────────────
  "status.queued": "En cua",
  "status.resolving": "Resolent",
  "status.fetchingInformation": "Obtenint informació",
  "status.downloading": "Preparant",
  "status.processing": "Processant",
  "status.ready": "A punt",
  "status.partial": "Parcial",
  "status.completed": "Completat",
  "status.failed": "Fallit",
  "status.cancelled": "Cancel·lat",
  "status.pending": "No descarregat",
  "status.downloaded": "Descarregat",
  "status.missing": "Fitxer no trobat",
  "status.unknown": "Estat desconegut",

  // ── format.* — quality profile labels ─────────────────────────────────────
  "format.min": "Mínima",
  "format.normal": "Normal · 720p",
  "format.max": "Màxima",
  "format.music": "Música (MP3 320)",
  "format.qualityAria": "Qualitat de descàrrega: {quality}",

  // ── info.* — media preview copy ───────────────────────────────────────────
  "info.playlist": "Llista de reproducció",
  "info.video": "Vídeo",
  "info.videoCountOne": "{count} vídeo",
  "info.videoCountMany": "{count} vídeos",
  "info.songCountOne": "{count} cançó",
  "info.songCountMany": "{count} cançons",
  "info.format": "Format",
  "info.embedSubs": "Incrusta els subtítols si estan disponibles",
  "info.starting": "S’està iniciant…",
  "info.downloadPlaylist": "Descarrega la llista de reproducció",
  "info.download": "Descarrega",

  // ── job.* — download job cards ────────────────────────────────────────────
  "job.untitled": "Element sense títol",
  "job.playlistPrefix": "Llista de reproducció · ",
  "job.playlistItemPrefix": "De la llista · ",
  "job.videoOf": "Vídeo {index} de {total}",
  "job.songOf": "Cançó {index} de {total}",
  "job.cancelAria": "Cancel·la la preparació de {title}",
  "job.cancel": "Cancel·la",
  "job.cancelling": "Cancel·lant…",
  "job.preparing": "S’està preparant el fitxer al servidor…",
  "job.progressAria": "Progrés de preparació de {title}",
  "job.itemProgressAria": "Progrés del vídeo {index}",
  "job.songProgressAria": "Progrés de la cançó {index}",
  "job.etaRemaining": "{eta} restants",
  "job.failed": "No s’ha pogut preparar el fitxer.",
  "job.cancelledHint": "Descàrrega cancel·lada. La pots tornar a provar o eliminar.",
  "job.retryAria": "Torna-ho a provar: {title}",
  "job.retrying": "S’està reintentant…",
  "job.deleteAria": "Elimina: {title}",
  "job.deleting": "S’està eliminant…",
  "job.playlistTally": "{ready}/{total}",
  "job.playlistTallyAria": "{ready} de {total} elements llestos",
  "job.openPlaylist": "Obre la llista de reproducció",
  "job.showItems": "Mostra els elements",
  "job.hideItems": "Amaga els elements",
  "job.itemsLoading": "S’estan carregant els elements…",
  "job.itemsFailed": "No s’han pogut carregar els elements de la llista.",
  "job.itemsEmpty": "Aquesta llista no té elements.",
  "job.retryItemAria": "Torna-ho a provar: {title}",

  // ── progress.* — progress indicators ──────────────────────────────────────
  "progress.label": "Progrés",
  "progress.inProgress": "En curs",

  // ── search.* — search bar defaults and YouTube search (#54) ───────────────
  "search.submit": "Cerca",
  "search.fieldLabel": "Cerca un vídeo o enganxa un enllaç",
  "search.openLink": "Obre l'enllaç",
  "search.resultCount": "{count} resultats",
  "search.resultCountOne": "1 resultat",
  "search.empty": "Cap resultat per a «{query}»",
  "search.emptyHint": "Enganxa'n l'enllaç si el coneixes.",
  "search.gaveUp":
    "No s'han pogut obtenir cançons de YouTube. Torna-ho a provar d'aquí a una estona o enganxa l'enllaç.",
  "search.backToResults": "Torna als resultats",
  "search.previewNote":
    "Vista prèvia del reproductor de YouTube. S'atura quan bloqueges la pantalla o tanques l'app.",
  "search.previewBlocked": "Aquest vídeo no permet la vista prèvia.",
  "search.openOnYouTube": "Obre a YouTube",
  "search.previewAria": "Reprodueix una vista prèvia de {title}",
  "search.alreadyDownloading": "S'està baixant",
  "search.untitled": "Sense títol",
  "search.loading": "S'està cercant…",
  "search.retry": "Torna-ho a provar",

  // ── url.* — URL input copy ────────────────────────────────────────────────
  "url.required": "Introdueix una URL de vídeo o de llista de reproducció.",
  "url.invalid": "Introdueix una URL http(s) vàlida.",
  "url.label": "URL de vídeo o de llista de reproducció",
  "url.placeholder": "Enganxa una URL de vídeo o de llista de reproducció",
  "url.submit": "Obtén la informació",

  // ── transfers.* — chunked device/offline hand-off ─────────────────────────
  "transfers.queued": "En cua",
  "transfers.sending": "S’està enviant el fitxer en lots…",
  "transfers.completed": "Transferència completada",
  "transfers.failedSend": "No s’ha pogut enviar el fitxer.",
  "transfers.cancelled": "Transferència cancel·lada.",
  "transfers.aborted": "La transferència s’ha cancel·lat.",
  "transfers.defaultTitle": "Fitxer",
  "transfers.prepareFailed":
    "No s’ha pogut preparar el fitxer per descarregar.",
  "transfers.incomplete":
    "La transferència s’ha interromput abans d’arribar al final.",
  "transfers.empty": "El fitxer rebut és buit.",
  "transfers.bytesOf": "{received} de {total}",
  "transfers.summary": "Fitxers {completed}/{total} · {percent} %",
  "transfers.panelTitle": "Transferències al dispositiu",
  "transfers.panelProgress": "Progrés de les transferències",
  "transfers.destinationOffline": "Per a ús sense connexió",
  "transfers.destinationDevice": "Fitxer per al dispositiu",
  "transfers.cancelAria": "Cancel·la la transferència",
  "transfers.retry": "Reprèn",
  "transfers.retryAria": "Reprèn la transferència",
  "transfers.dismiss": "Descarta la transferència",
  "transfers.progressAria":
    "Progrés de la transferència de «{title}»",
  "transfers.inlineQueued": "En cua per enviar el fitxer…",
  "transfers.inlineSending":
    "S’està enviant el fitxer en lots… {bytes}",

  // ── downloads.* — download-job provider fallbacks ─────────────────────────
  "downloads.loadFailed": "No s’han pogut carregar les descàrregues.",

  // ── media.* — media-token hooks ───────────────────────────────────────────
  "media.openFailed": "No s’ha pogut obrir el fitxer multimèdia.",

  // ── api.* — local fallbacks (server-provided text stays untouched) ────────
  "api.network": "No hi ha connexió amb el servidor.",
  "api.offlineUnavailable":
    "Aquesta acció necessita connexió. Torna-ho a provar quan recuperis la xarxa.",
  "api.requestFailed": "La petició ha fallat ({status}).",
  "api.coverRead": "No s’ha pogut llegir la imatge.",
  "api.coverTooLarge": "La imatge supera el límit de 5 MiB.",
  "api.coverTypeUnsupported": "Format no admès. Fes servir JPEG, PNG o WebP.",

  // ── userMenu.* — account menu copy ────────────────────────────────────────
  "userMenu.account": "Compte de {email}",
  "userMenu.roleAdmin": "Administració",
  "userMenu.roleUser": "Usuari",
  "userMenu.switchAccount": "Canvia de compte",

  // ── library.* — Biblioteca sections, sorting and list states ──────────────
  "library.songs": "Cançons",
  "library.videos": "Vídeos",
  "library.albums": "Àlbums",
  "library.artists": "Artistes",
  "library.songOne": "cançó",
  "library.songMany": "cançons",
  "library.videoOne": "vídeo",
  "library.videoMany": "vídeos",
  "library.loadingSongs": "S’estan carregant les cançons…",
  "library.loadingVideos": "S’estan carregant els vídeos…",
  "library.loadFailedSongs": "No s’han pogut carregar les cançons.",
  "library.loadFailedVideos": "No s’han pogut carregar els vídeos.",
  "library.emptyTitleSongs": "Encara no hi ha cançons",
  "library.emptyTitleVideos": "Encara no hi ha vídeos",
  "library.emptyBodySongs": "Les cançons que descarreguis apareixeran aquí.",
  "library.emptyBodyVideos": "Els vídeos que descarreguis apareixeran aquí.",
  "library.sortBy": "Ordena per: {label}",
  "library.sortDownloaded": "Data de descàrrega",
  "library.sortTitle": "Títol (A–Z)",
  "library.searchEmptyTitle": "Cap resultat per a la cerca",
  "library.searchEmptyBody":
    "No hi ha cap {item} que coincideixi amb «{query}». Prova un altre terme o neteja la cerca.",
  "library.pageRange": "{from}–{to} de {total}",
  "library.removeTitle": "Voleu treure aquest element?",
  "library.removeBodyPrefix": "S’amagarà ",
  "library.removeBodySuffix":
    " dels vostres {items}. El fitxer compartit no s’elimina i la descàrrega es conserva a l’historial.",
  "library.removed": "Tret de la biblioteca",
  "library.removeFailed": "No s’ha pogut eliminar",
  "library.trackUpdated": "Cançó actualitzada",
  "library.sectionAria": "Secció de la biblioteca",
  "library.searchActiveAria":
    "Cerca a la biblioteca (activa: «{query}»)",
  "library.searchAria": "Cerca a la biblioteca",
  "library.searchPlaceholder": "Cerca per títol, artista o àlbum",
  "library.closeSearch": "Tanca la cerca",

  // ── playlists.* — curated and shared playlist list ────────────────────────
  "playlists.curated": "Les meves llistes",
  "playlists.create": "Crea una llista",
  "playlists.loadingCurated": "S’estan carregant les teves llistes…",
  "playlists.emptyTitle": "Encara no hi ha llistes",
  "playlists.emptyBody":
    "Crea una llista per agrupar cançons en l’ordre que vulguis.",
  "playlists.shared": "Compartides amb mi",
  "playlists.loadCuratedFailed":
    "No s’han pogut carregar les teves llistes.",
  "playlists.loadSharedFailed":
    "No s’han pogut carregar les llistes compartides amb tu.",
  "playlists.created": "«{name}» creada",
  "playlists.sharedBy": "Compartida per {owner}",
  "playlists.otherUser": "un altre usuari",

  // ── playlistDialog.* — create/edit playlist dialog ────────────────────────
  "playlistDialog.editTitle": "Edita la llista",
  "playlistDialog.createTitle": "Crea una llista",
  "playlistDialog.editBody": "Actualitza el nom i la descripció.",
  "playlistDialog.createBody":
    "Posa un nom a la llista. Després hi pots afegir cançons.",
  "playlistDialog.name": "Nom",
  "playlistDialog.description": "Descripció (opcional)",
  "playlistDialog.portrait": "Portada",
  "playlistDialog.choosePortrait": "Tria una imatge",
  "playlistDialog.changePortrait": "Canvia la imatge",
  "playlistDialog.removePortrait": "Treu la imatge",
  "playlistDialog.nameRequired": "Cal un nom per a la llista.",
  "playlistDialog.descriptionTooLong":
    "La descripció no pot superar els {max} caràcters.",
  "playlistDialog.saveFailed":
    "No s’ha pogut desar la llista de reproducció.",

  // ── groupEdit.* — bulk artist/album rename dialog ─────────────────────────
  "groupEdit.albumTitle": "Edita l’àlbum",
  "groupEdit.groupTitle": "Edita el grup",
  "groupEdit.applies": "S’aplicarà a {count} {songs}.",
  "groupEdit.artistOptionalNote": "L’artista és opcional.",
  "groupEdit.albumRequired": "Cal un nom per a l’àlbum.",
  "groupEdit.artistRequired": "Cal un nom per a l’artista.",
  "groupEdit.partialFailed":
    "No s’han pogut desar {failed} de {total} cançons. Torna-ho a provar.",
  "groupEdit.saveFailed": "No s’han pogut desar els canvis del grup.",
  "groupEdit.album": "Àlbum",
  "groupEdit.artistOptional": "Artista (opcional)",
  "groupEdit.artist": "Artista",

  // ── admin.* — user administration page ────────────────────────────────────
  "admin.title": "Usuaris",
  "admin.subtitle":
    "Aprova o revoca l’accés dels comptes. Els canvis són immediats al servidor.",
  "admin.refresh": "Actualitza",
  "admin.loading": "Carregant usuaris…",
  "admin.emptyTitle": "Encara no hi ha usuaris",
  "admin.emptyBody":
    "Quan algú creï un compte, apareixerà aquí per aprovar-lo.",
  "admin.summary": "{total} usuaris · {pending} pendents d’aprovació",
  "admin.approved": "Aprovat",
  "admin.pending": "Pendent",
  "admin.admin": "Administrador",
  "admin.user": "Usuari",
  "admin.self": "Tu",
  "admin.approvedAt": "Aprovat el {date}",
  "admin.createdAt": "Creat el {date}",
  "admin.resetPassword": "Restableix la contrasenya",
  "admin.resetSelfTitle":
    "Utilitza Configuració per canviar la teva contrasenya",
  "admin.revoke": "Revoca",
  "admin.revokeSelfTitle": "No pots revocar el teu propi compte",
  "admin.approve": "Aprova",
  "admin.accessApproved": "Accés aprovat per a {email}",
  "admin.accessRevoked": "Accés revocat per a {email}",
  "admin.loadFailed": "No s’ha pogut carregar la llista.",
  "admin.updateFailed": "No s’ha pogut actualitzar l’usuari.",
  "admin.noEmail": "(sense correu)",
  "admin.passwordReset": "Contrasenya restablerta per a {email}",

  // ── adminReset.* — one-time temporary password dialog ─────────────────────
  "adminReset.titleReset": "Restableix la contrasenya",
  "adminReset.titleDone": "Contrasenya restablerta",
  "adminReset.descriptionReset":
    "Restableixes la contrasenya de {email}. Totes les seves sessions s’hauran de tancar.",
  "adminReset.descriptionDone":
    "La contrasenya temporal de {email} només es mostra una vegada.",
  "adminReset.temporaryPassword": "Contrasenya temporal",
  "adminReset.generate": "Genera",
  "adminReset.generateHelp": "Crea una contrasenya temporal forta.",
  "adminReset.generateFailed":
    "Aquest navegador no permet generar una contrasenya segura. Escriu-ne una manualment.",
  "adminReset.fieldHint":
    "Entre {min} i {max} caràcters. La contrasenya generada en té {generated}.",
  "adminReset.minError":
    "La contrasenya ha de tenir com a mínim {min} caràcters.",
  "adminReset.maxError":
    "La contrasenya no pot superar els {max} caràcters.",
  "adminReset.resetFailed": "No s’ha pogut restablir la contrasenya.",
  "adminReset.copy": "Copia",
  "adminReset.copied": "Copiat",
  "adminReset.copyAria": "Copia la contrasenya",
  "adminReset.copyFailed":
    "No s’ha pogut copiar automàticament. Selecciona la contrasenya i copia-la manualment.",
  "adminReset.warningOneTime":
    "No es tornarà a mostrar. Desa-la ara en un lloc segur.",
  "adminReset.warningSessionsPrefix": "En restablir-la, es tancaran ",
  "adminReset.warningSessionsBold": "totes les sessions",
  "adminReset.warningSessionsSuffix":
    " d’aquest compte. La contrasenya només es mostrarà una vegada.",
  "adminReset.resetting": "Restablint…",
  "adminReset.resetAction": "Restableix la contrasenya",

  // ── addToPlaylist.* — add-track picker dialog ─────────────────────────────
  "addToPlaylist.title": "Afegeix a una llista",
  "addToPlaylist.untitled": "Cançó sense títol",
  "addToPlaylist.loading": "S’estan carregant les llistes…",
  "addToPlaylist.listAria": "Les meves llistes",
  "addToPlaylist.empty":
    "Encara no tens cap llista de reproducció. Crea’n una aquí sota.",
  "addToPlaylist.loadFailed": "No s’han pogut carregar les llistes.",
  "addToPlaylist.addFailed": "No s’ha pogut afegir la cançó.",
  "addToPlaylist.alreadyThere": "«{track}» ja era a «{playlist}»",
  "addToPlaylist.added": "«{track}» afegit a «{playlist}»",
  "addToPlaylist.nameLabel": "Nom de la llista",
  "addToPlaylist.createAndAdd": "Crea i afegeix",
  "addToPlaylist.createFailed":
    "No s’ha pogut crear la llista de reproducció.",
  "addToPlaylist.createAddFailed":
    "La llista s’ha creat, però no s’ha pogut afegir la cançó.",
  "addToPlaylist.createAddFailedWith":
    "La llista s’ha creat, però no s’ha pogut afegir la cançó: {message}",

  // ── share.* — playlist sharing dialog ─────────────────────────────────────
  "share.title": "Comparteix la llista",
  "share.description":
    "Les persones convidades poden escoltar i descarregar les cançons, però no poden editar la llista.",
  "share.share": "Comparteix",
  "share.emailRequired": "Escriu el correu electrònic de la persona.",
  "share.emailInvalid": "Escriu un correu electrònic vàlid.",
  "share.loadFailed":
    "No s’ha pogut carregar la llista de destinataris.",
  "share.sharedWith": "Llista compartida amb {email}",
  "share.failed":
    "No s’ha pogut compartir la llista amb aquest correu.",
  "share.accessRevoked": "Accés retirat a {email}",
  "share.revokeFailed":
    "No s’ha pogut retirar l’accés d’aquesta persona.",
  "share.recipients": "Amb accés",
  "share.loadingRecipients": "S’estan carregant els destinataris…",
  "share.noShares": "Encara no has compartit aquesta llista amb ningú.",
  "share.readOnly": "Només lectura",
  "share.revokeAria": "Retira l’accés a {email}",

  // ── track.* — track metadata and cover dialog ─────────────────────────────
  "track.editTitle": "Edita els detalls",
  "track.untitled": "Cançó sense títol",
  "track.cover": "Portada",
  "track.coverHint": "JPEG, PNG o WebP · màxim 5 MiB",
  "track.chooseImage": "Tria una imatge",
  "track.chooseCoverAria": "Tria una imatge de portada",
  "track.discardImage": "Descarta la imatge",
  "track.restoreCover": "Recupera la portada",
  "track.removeCover": "Treu la portada",
  "track.titleLabel": "Títol",
  "track.artist": "Artista",
  "track.album": "Àlbum",
  "track.formatUnsupported":
    "Format no admès ({type}). Fes servir JPEG, PNG o WebP.",
  "track.unknownFormat": "desconegut",
  "track.saveFailed": "No s’han pogut desar els canvis de la cançó.",

  // ── artists.* — artist/album grouping page ────────────────────────────────
  "artists.unknownArtist": "Artista desconegut",
  "artists.unknownAlbum": "Àlbum desconegut",
  "artists.groupBy": "Agrupa la música per",
  "artists.backToArtists": "Torna als artistes",
  "artists.backToAlbums": "Torna als àlbums",
  "artists.editAlbum": "Edita l’àlbum",
  "artists.editGroup": "Edita el grup",
  "artists.emptyTitle": "Encara no hi ha artistes ni àlbums",
  "artists.emptyBody":
    "Les cançons descarregades apareixeran aquí, agrupades per artista i àlbum.",
  "artists.loading": "S’està carregant la música…",
  "artists.loadFailed": "No s’han pogut carregar les cançons.",
  "artists.applied": "Canvis aplicats",

  // ── playlistAdd.* — track picker for a curated playlist ───────────────────
  "playlistAdd.title": "Afegeix cançons",
  "playlistAdd.addFailed": "No s’ha pogut afegir la cançó a la llista",
  "playlistAdd.removeFailed": "No s’ha pogut treure la cançó de la llista",
  "playlistAdd.loading": "S’està carregant la llista…",
  "playlistAdd.searchLabel": "Cerca cançons",
  "playlistAdd.filterAll": "Tot",
  "playlistAdd.filterImages": "Imatges",
  "playlistAdd.notFoundTitle": "No s’ha trobat la llista de reproducció",
  "playlistAdd.emptyLibraryTitle":
    "Encara no hi ha cançons a la biblioteca",
  "playlistAdd.emptyLibraryBody":
    "Descarrega vídeos o àudio des de l’Inici i apareixeran aquí per afegir-los a la llista.",
  "playlistAdd.goHome": "Ves a l’Inici",
  "playlistAdd.emptyFilterTitle": "Aquí no hi ha res",
  "playlistAdd.emptyFilterBody":
    "Prova un altre filtre per veure més cançons de la biblioteca.",
  "playlistAdd.addAria": "Afegeix a la llista",
  "playlistAdd.removeAria": "Treu de la llista",

  // ── playlistDetail.* — imported playlist detail ───────────────────────────
  "playlistDetail.loadFailed":
    "No s’ha pogut carregar la llista de reproducció.",
  "playlistDetail.offlineTitle":
    "Aquesta llista no està disponible sense connexió",
  "playlistDetail.notFoundTitle":
    "No s’ha trobat la llista de reproducció",
  "playlistDetail.offlineBody":
    "Obre aquesta llista una vegada amb connexió perquè les seves dades es desin al dispositiu.",
  "playlistDetail.notFoundBody":
    "Aquesta llista de reproducció no existeix.",
  "playlistDetail.deleteAria": "Elimina la llista de reproducció",
  "playlistDetail.downloaded": "{ready} de {total} descarregats",
  "playlistDetail.failedCount": " · {count} fallits",
  "playlistDetail.progress": "Progrés de preparació de la llista",
  "playlistDetail.zipAria":
    "Descarrega la llista de reproducció en un ZIP",
  "playlistDetail.loading":
    "S’està carregant la llista de reproducció…",
  "playlistDetail.noItemsFailedTitle": "No hi ha elements descarregats",
  "playlistDetail.noItemsTitle": "No hi ha elements per mostrar",
  "playlistDetail.noItemsFailedBody":
    "Les descàrregues que no s’han pogut completar es mostren a l’inici, a «Descàrregues fallides».",
  "playlistDetail.noItemsBody":
    "Aquesta llista de reproducció encara no té cap element per descarregar.",
  "playlistDetail.failedSummaryOne":
    "{count} element no s’ha pogut descarregar. Consulta «Descàrregues fallides» a l’inici.",
  "playlistDetail.failedSummaryMany":
    "{count} elements no s’han pogut descarregar. Consulta «Descàrregues fallides» a l’inici.",
  "playlistDetail.confirmDeleteTitle":
    "Voleu eliminar la llista de reproducció?",
  "playlistDetail.confirmDeletePrefix": "S’eliminarà ",
  "playlistDetail.confirmDeleteSuffix":
    " i els seus elements. Els fitxers multimèdia compartits no s’eliminen i les descàrregues es conserven a l’historial.",
  "playlistDetail.deleted": "Llista de reproducció eliminada",
  "playlistDetail.deleteFailed":
    "No s’ha pogut eliminar la llista de reproducció",
  "playlistDetail.zipFailed": "No s’ha pogut descarregar el ZIP",
  "playlistDetail.retryDownload": "Torna a descarregar",

  // ── userPlaylist.* — curated playlist detail ──────────────────────────────
  "userPlaylist.updated": "Llista de reproducció actualitzada",
  "userPlaylist.removedTrack": "Cançó treta de la llista",
  "userPlaylist.removeFailed":
    "No s’ha pogut treure la cançó de la llista",
  "userPlaylist.orderFailed":
    "No s’ha pogut desar l’ordre de la llista",
  "userPlaylist.options": "Opcions de la llista",
  "userPlaylist.delete": "Elimina la llista",
"userPlaylist.removeFromMine": "Elimina de les meves llistes",
"userPlaylist.confirmRemoveTitle": "Vols treure aquesta llista?",
"userPlaylist.confirmRemoveBody": "Només desapareixerà de les teves llistes; els altres usuaris la conserven.",
  "userPlaylist.emptyTitle": "Aquesta llista és buida",
  "userPlaylist.emptyOwnerBody":
    "Afegeix cançons de la vostra biblioteca per començar a escoltar-les en ordre.",
  "userPlaylist.emptyOtherBody":
    "El propietari encara no hi ha afegit cap cançó.",
  "userPlaylist.confirmDeleteSuffix":
    "Les cançons continuen a la vostra biblioteca; els fitxers multimèdia compartits no s’eliminen.",
  "userPlaylist.deleting": "Eliminant…",
  "userPlaylist.moveUp": "Mou amunt",
  "userPlaylist.moveDown": "Mou avall",
  "userPlaylist.removeFromPlaylist": "Treu de la llista",

  // ── help.* — installation and download guide ──────────────────────────────
  "help.title": "Ajuda",
  "help.intro":
    "Aquí trobaràs com instal·lar Vidfetch com una aplicació web i com descarregar música i vídeos per tenir-los a mà.",
  "help.sectionAria": "Secció de l’ajuda",
  "help.install": "Instal·lació",
  "help.download": "Com descarregar",
  "help.installWeb": "Instal·la Vidfetch com a aplicació web",
  "help.installIntro":
    "Vidfetch s’instal·la des del navegador. No cal cap botiga d’aplicacions: un cop instal·lada, s’obre en una finestra pròpia i continua funcionant sense connexió.",
  "help.chooseDevice": "Tria el teu dispositiu",
  "help.chooseDeviceHelp":
    "Els passos canvien segons el navegador i el sistema operatiu.",
  "help.deviceAria": "Dispositiu per instal·lar Vidfetch",
  "help.platformAndroid": "Android",
  "help.platformIphone": "iPhone",
  "help.platformDesktop": "Escriptori",
  "help.tipsTitle": "Abans de començar",
  "help.tip1":
    "Android i escriptori: cal un navegador Chromium actualitzat (Chrome, Edge o Brave).",
  "help.tip2":
    "iPhone i iPad: cal Safari; els altres navegadors no permeten instal·lar l’aplicació.",
  "help.tip3":
    "Un cop instal·lada, s’obre en mode autònom, sense la barra del navegador.",
  "help.tip4":
    "La biblioteca desada per a ús sense connexió continua disponible fora de línia.",
  "help.androidHeading": "Android amb Chrome",
  "help.androidSummary":
    "Cal un navegador Chromium, com Chrome, Edge o Brave. El menú pot canviar una mica segons el navegador.",
  "help.androidStep1Title": "Obre Vidfetch al Chrome",
  "help.androidStep1Detail":
    "Inicia la sessió amb el compte que vols fer servir.",
  "help.androidStep2Title": "Toca el menú de tres punts",
  "help.androidStep2Detail":
    "És a la cantonada superior dreta del navegador.",
  "help.androidStep3Title":
    "Tria «Afegeix a la pantalla d’inici» o «Instal·la l’aplicació»",
  "help.androidStep3Detail":
    "El text exacte depèn de la versió del navegador.",
  "help.androidStep4Title": "Confirma la instal·lació",
  "help.androidStep4Detail":
    "La icona de Vidfetch apareixerà a la pantalla d’inici.",
  "help.androidNote":
    "Després d’instal·lar-la, l’aplicació s’obre en una finestra pròpia i les cançons desades per a ús sense connexió continuen disponibles.",
  "help.iphoneHeading": "iPhone amb Safari",
  "help.iphoneSummary":
    "A l’iPhone, la instal·lació només funciona amb Safari; els altres navegadors no ofereixen aquesta opció.",
  "help.iphoneStep1Title": "Obre Vidfetch al Safari",
  "help.iphoneStep1Detail":
    "Assegura’t que hi ets amb el compte que vols fer servir.",
  "help.iphoneStep2Title": "Toca el botó Compartir",
  "help.iphoneStep2Detail":
    "És la icona del quadrat amb una fletxa cap amunt, a la barra inferior.",
  "help.iphoneStep3Title": "Tria «Afegeix a la pantalla d’inici»",
  "help.iphoneStep3Detail":
    "Pot caldre desplaçar-se per la llista d’accions.",
  "help.iphoneStep4Title": "Confirma amb «Afegeix»",
  "help.iphoneStep4Detail":
    "La icona de Vidfetch apareixerà a la pantalla d’inici.",
  "help.iphoneNote":
    "Un cop afegida, l’aplicació s’obre en mode autònom, sense la barra del navegador, i les cançons desades per a ús sense connexió continuen disponibles.",
  "help.desktopHeading": "Escriptori amb Chrome o Edge",
  "help.desktopSummary":
    "Cal un navegador Chromium que admeti aplicacions web instal·lables, com Chrome o Edge.",
  "help.desktopStep1Title": "Obre Vidfetch al Chrome o a l’Edge",
  "help.desktopStep1Detail":
    "També funciona en altres navegadors Chromium actualitzats.",
  "help.desktopStep2Title":
    "Fes servir la icona d’instal·lació de la barra d’adreces",
  "help.desktopStep2Detail":
    "Si no la veus, obre el menú del navegador i tria «Instal·la Vidfetch».",
  "help.desktopStep3Title": "Confirma la instal·lació",
  "help.desktopStep3Detail":
    "Es crearà una finestra pròpia i una entrada al menú d’aplicacions de l’ordinador.",
  "help.desktopNote":
    "La finestra instal·lada funciona com una aplicació independent i conserva l’accés a la biblioteca desada per a ús sense connexió.",
  "help.downloadTitle": "Com descarregar",
  "help.downloadIntro":
    "Les descàrregues comencen sempre a Inici. Un cop acaben, els fitxers s’afegeixen sols a Biblioteca.",
  "help.downloadStep1Title": "Obre Inici i enganxa l’enllaç",
  "help.downloadStep1Detail":
    "Copia l’adreça d’un vídeo o d’una llista de YouTube i enganxa-la al camp d’Inici. Prem el botó de consulta per veure què es pot descarregar.",
  "help.downloadStep2Title": "Tria la qualitat",
  "help.downloadStep2Detail":
    "Al menú de qualitat tria «Mínima» (fins a 480p; baixa automàticament a altures menors si cal), «Normal» (fins a 720p, que també baixa a altures menors si cal) o «Màxima» (la millor qualitat disponible). El menú de qualitat s’obre sempre en «Música (MP3 320)», que és l’opció per defecte; per a les fonts que només tenen so és l’única opció; si el servidor no pot convertir el so a MP3, envia el fitxer d’àudio original. Si el servidor no pot servir la qualitat de vídeo triada, agafa automàticament el millor flux que trobi, així que triar una qualitat no bloqueja mai la descàrrega. Si el vídeo admet subtítols i els vols, activa «Incrusta els subtítols si estan disponibles» abans de descarregar.",
  "help.downloadStep3Title": "Inicia la descàrrega",
  "help.downloadStep3Detail":
    "El progrés de cada element es mostra a Inici. Pots seguir navegant per la resta de l’aplicació mentre la descàrrega continua. Quan el fitxer ja és al servidor, s’envia al dispositiu per lots i l’aplicació mostra una barra de progrés amb la velocitat de la transferència.",
  "help.libraryTitle": "On apareix cada cosa",
  "help.library1":
    "A Biblioteca, Cançons i Vídeos mostren els fitxers descarregats.",
  "help.library2":
    "Els àlbums i els artistes agrupen automàticament les cançons descarregades, també les d’una llista de YouTube.",
  "help.library3":
    "El progrés i els errors de la descàrrega es queden a Inici; no apareixen a Biblioteca.",
  "help.failedNote":
    "Els elements que fallen o els vídeos privats no arriben mai a Biblioteca. Només apareixen a la secció «Descàrregues fallides» d’Inici, on pots tornar-ho a provar o cancel·lar-ho.",
  "help.offlineTitle": "Escolta sense connexió",
  "help.offlineStep1Title": "Toca la icona del núvol",
  "help.offlineStep1Detail":
    "A cada cançó o vídeo de Biblioteca, el control del núvol desa una còpia al dispositiu.",
  "help.offlineStep2Title": "Espera la marca de verificació",
  "help.offlineStep2Detail":
    "Quan el núvol es converteix en una marca verda, el fitxer ja es pot reproduir sense connexió, fins i tot en mode avió.",

  // ── player.* — docked and full-screen playback ────────────────────────────
  "player.unknownArtist": "Artista desconegut",
  "player.pickSong": "Tria una cançó per començar a escoltar",
  "player.previous": "Cançó anterior",
  "player.next": "Cançó següent",
  "player.shuffle": "Activa o desactiva l’ordre aleatori",
  "player.seek": "Posició de reproducció",
  "player.positionOf": "{position} de {duration}",
  "player.minimize": "Minimitza el reproductor",
  "player.expand": "Obre el reproductor a pantalla completa",
  "player.label": "Reproductor",
  "player.nothingPlaying": "No s’està reproduint res",
  "player.volume": "Volum",
  "player.close": "Tanca el reproductor",
  "nowPlaying.aria": "Ara sonant",
  "nowPlaying.playing": "S’està reproduint",
  "video.label": "Reproductor de vídeo",
  "video.previous": "Vídeo anterior",
  "video.next": "Vídeo següent",
  "video.minimize": "Minimitza",
  "video.maximize": "Maximitza",
  "video.close": "Tanca el vídeo",
  "video.updated": "Detalls actualitzats",
} as const;

/** Union of every valid translation key. */
export type MessageKey = keyof typeof ca;
