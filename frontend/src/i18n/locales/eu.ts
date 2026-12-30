import type { MessageKey } from "./ca";

/**
 * Basque catalog. Typed against the Catalan keys, so a missing or misspelled
 * translation is a TypeScript error at build time.
 */
export const eu = {
  // ── common.* ──────────────────────────────────────────────────────────────
  "common.appName": "Vidfetch",
  "common.loading": "Kargatzen ari da…",
  "common.loadingShort": "Kargatzen…",
  "common.skipToContent": "Joan edukira",
  "common.retry": "Saiatu berriro",
  "common.reload": "Kargatu berriro",
  "common.signOut": "Amaitu saioa",
  "common.poweredBy": "yt-dlp-rekin egina",
  "common.notifications": "Jakinarazpenak",
  "common.cancel": "Utzi",
  "common.close": "Itxi",
  "common.delete": "Ezabatu",
  "common.save": "Gorde",
  "common.create": "Sortu",
  "common.apply": "Aplikatu",
  "common.done": "Eginda",
  "common.previous": "Aurrekoa",
  "common.next": "Hurrengoa",
  "common.moreActions": "Ekintza gehiago",
  "common.downloadFile": "Deskargatu fitxategia",
  "common.editDetails": "Editatu xehetasunak",
  "common.play": "Erreproduzitu",
  "common.pause": "Pausatu",
  "common.audio": "Audioa",
  "common.images": "Irudiak",
  "common.file": "fitxategia",
  "common.nameTooLong": "Izenak ezin ditu {max} karaktere baino gehiago izan.",

  // ── nav.* ─────────────────────────────────────────────────────────────────
  "nav.main": "Nabigazio nagusia",
  "nav.home": "Deskargatu",
  "nav.library": "Liburutegia",
  "nav.playlists": "Zerrendak",
  "nav.settings": "Ezarpenak",
  "nav.help": "Laguntza",
  "nav.admin": "Admin",
  "nav.administration": "Administrazioa",
  "nav.playlist": "Zerrenda",
  "nav.importedPlaylist": "Inportatutako zerrenda",
  "nav.addTracks": "Gehitu abestiak",
  "nav.poweredBy": "yt-dlp-rekin funtzionatzen du",

  // ── auth.* ────────────────────────────────────────────────────────────────
  "auth.signIn": "Hasi saioa",
  "auth.signUp": "Sortu kontu bat",
  "auth.createAccount": "Sortu kontua",
  "auth.accessType": "Sarbide mota",
  "auth.email": "Helbide elektronikoa",
  "auth.password": "Pasahitza",
  "auth.tagline": "Zure bideo eta audio deskargatzailea",
  "auth.loginSubtitle":
    "Jarraitzeko, erabili zure helbide elektronikoa eta pasahitza.",
  "auth.emailRequired": "Sartu zure helbide elektronikoa.",
  "auth.emailInvalid": "Helbide elektronikoaren formatua ez da baliozkoa.",
  "auth.passwordRequired": "Sartu zure pasahitza.",
  "auth.passwordMin":
    "Pasahitzak gutxienez {min} karaktere izan behar ditu.",
  "auth.passwordMinHint": "Gutxienez {min} karaktere.",
  "auth.hidePassword": "Ezkutatu pasahitza",
  "auth.showPassword": "Erakutsi pasahitza",
  "auth.loginFailed": "Ezin izan da saioa hasi. Saiatu berriro.",
  "auth.pendingNotice":
    "Kontu berriak administratzaile batek onartu arte egongo dira zain. Behin onartuta, edukia deskargatu ahal izango duzu.",
  "auth.termsNotice":
    "Jarraitzean, erabilera-baldintzak eta pribatutasun-politika onartzen dituzu. Zure kontua zure identifikatzeko soilik erabiltzen dugu.",
  "auth.loadingAccount": "Zure kontua kargatzen…",
  "auth.loadingProfile": "Profila kargatzen…",
  "auth.profileErrorTitle": "Ezin izan da zure profila kargatu",
  "auth.serviceError": "Zerbitzuak ez du behar bezala erantzun.",
  "auth.profileErrorBody":
    "Egiaztatu konexioa eta saiatu berriro. Arazoa jarraitzen badu, amaitu saioa eta sartu berriro.",
  "auth.notAuthorizedTitle": "Baimenik gabeko sarbidea",
  "auth.notAuthorizedBody":
    "Atal hau administratzaileentzat soilik dago erabilgarri. Akatsa dela uste baduzu, jarri harremanetan aplikazioaren administratzailearekin.",
  "auth.backHome": "Itzuli hasierara",
  "auth.pendingTitle": "Onarpenaren zain dagoen kontua",
  "auth.pendingBody":
    "Zure kontua behar bezala sortu da, baina oraindik ez du deskargatzeko sarbiderik. Administratzaile batek eskuz onartu behar du.",
  "auth.pendingRefresh": "Eguneratu egoera",
  "auth.pendingHelp":
    "Denbora luzea daramazula itxaroten baduzu, jarri harremanetan aplikazioaren administratzailearekin eta adierazi aurreko helbide elektronikoa.",
  "auth.errorInvalidCredentials":
    "Helbide elektronikoa edo pasahitza ez dira zuzenak.",
  "auth.errorEmailTaken":
    "Badago jada helbide elektroniko horrekin kontu bat.",
  "auth.errorWeakPassword":
    "Pasahitza ahulegia da. Erabili gutxienez 8 karaktere.",
  "auth.errorInvalidEmail": "Helbide elektronikoa ez da baliozkoa.",
  "auth.errorSessionExpired": "Saioa iraungi da. Hasi saioa berriro.",
  "auth.errorApprovalRequired": "Zure kontua ez dago oraindik onartuta.",
  "auth.errorAdminRequired":
    "Ekintza honek administratzaile-baimenak behar ditu.",
  "auth.errorInvalidRequest":
    "Berrikusi sartutako datuak eta saiatu berriro.",
  "auth.errorUnexpected": "Ustekabeko errore bat gertatu da.",

  // ── settings.* ────────────────────────────────────────────────────────────
  "settings.title": "Hobespenak",
  "settings.subtitle":
    "Doitu itxura, hizkuntza eta zure kontuaren segurtasuna.",
  "settings.appearance": "Itxura",
  "settings.colorMode": "Kolore modua",
  "settings.colorModeHelp":
    "«Sistema» gailuaren ezarpenari jarraitzen dio; «Argia» eta «Iluna» haren gainetik jartzen dira.",
  "settings.themeSystem": "Sistema",
  "settings.themeLight": "Argia",
  "settings.themeDark": "Iluna",
  "settings.showingTheme": "Uneko gaia: {theme}.",
  "settings.language": "Hizkuntza",
  "settings.languageLabel": "Interfazearen hizkuntza",
  "settings.languageHelp":
    "Aukeratu interfazearen hizkuntza. Berehala aplikatzen da eta nabigatzaile honetan gordetzen da.",
  "settings.languageChanged": "Hizkuntza aldatuta: {language}.",
  "settings.security": "Segurtasuna",
  "settings.securityBody":
    "Aldatu zure kontuaren pasahitza. Administratzaile batek pasahitza berrezarri badizu, ordeztu hemen aldi baterakoa.",
  "settings.currentPassword": "Oraingo pasahitza",
  "settings.newPassword": "Pasahitz berria",
  "settings.confirmPassword": "Errepikatu pasahitz berria",
  "settings.passwordHint": "{min} eta {max} karaktere artean.",
  "settings.currentRequired": "Sartu oraingo pasahitza.",
  "settings.newRequired": "Sartu pasahitz berri bat.",
  "settings.newMin":
    "Pasahitz berriak gutxienez {min} karaktere izan behar ditu.",
  "settings.newMax":
    "Pasahitz berriak ezin ditu {max} karaktere baino gehiago izan.",
  "settings.newSame": "Pasahitz berriak oraingoa ezberdina izan behar du.",
  "settings.confirmRequired": "Errepikatu pasahitz berria.",
  "settings.confirmMismatch": "Pasahitz berriak ez datoz bat.",
  "settings.passwordUpdated": "Pasahitza eguneratuta",
  "settings.passwordFailed":
    "Ezin izan da pasahitza aldatu. Saiatu berriro.",
  "settings.hideCurrent": "Ezkutatu oraingo pasahitza",
  "settings.showCurrent": "Erakutsi oraingo pasahitza",
  "settings.hideNew": "Ezkutatu pasahitz berria",
  "settings.showNew": "Erakutsi pasahitz berria",
  "settings.changing": "Aldatzen…",
  "settings.changePassword": "Aldatu pasahitza",

  // ── dashboard.* ───────────────────────────────────────────────────────────
  "dashboard.fetching": "Informazioa lortzen…",
  "dashboard.infoFailed": "Ezin izan da informazioa lortu.",
  "dashboard.downloadStarted": "Deskarga hasita",
  "dashboard.downloadFailed": "Ezin izan da deskarga hasi",
  "dashboard.cancelFailed": "Ezin izan da deskarga bertan behera utzi",
  "dashboard.retryStarted": "Deskarga berriro saiatzen",
  "dashboard.retryFailed": "Ezin izan da deskarga berriro saiatu",
  "dashboard.deleted": "Deskarga ezabatuta",
  "dashboard.deleteFailed": "Ezin izan da deskarga ezabatu",
  "dashboard.emptyTitle": "Oraindik ez dago aurreikusteko ezer",
  "dashboard.emptyBody":
    "Itsatsi bideo edo erreprodukzio-zerrenda baten URLa goian, xehetasunak berrikusteko deskargatu aurretik.",
  "dashboard.platforms": "Onartutako plataformak",
  "dashboard.platformsHelp":
    "Itsatsi plataforma hauetako edozeinen esteka, edo yt-dlp-rekin bateragarria den beste edozein gunetakoa, hasteko.",
  "dashboard.activeDownloads": "Deskarga aktiboak",
  "dashboard.noActive": "Ez dago deskarga aktiborik.",
  "dashboard.failedDownloads": "Huts egindako edo bertan behera utzitako deskargak",
  "dashboard.recentlyFinished": "Duela gutxi amaituta",

  // ── offline.* ─────────────────────────────────────────────────────────────
  "offline.syncing": "Sinkronizatzen…",
  "offline.offline": "Konexiorik ez",
  "offline.offlineCached": "Konexiorik ez · gordetako datuak",
  "offline.pendingOne": "{count} aldaketa zain",
  "offline.pendingMany": "{count} aldaketa zain",
  "offline.sync": "Sinkronizatu",
  "offline.dismiss": "Ezkutatu abisua",
  "offline.queuedMutation":
    "Gailuan gordeta; konexioa itzultzean sinkronizatuko da.",
  "offline.queueFull":
    "Lineaz kanpoko ilara beteta dago (200 aldaketa). Konektatu aldaketak sinkronizatzeko, gehiago gehitu aurretik.",
  "offline.syncFailed": "Ezin izan dira aldaketak sinkronizatu.",
  "offline.quotaExceeded":
    "Ez dago nahikoa leku gailuan abesti hau lineaz kanpo gordetzeko.",
  "offline.storageUnavailable":
    "Nabigatzaile honek ez du uzten multimedia lineaz kanpo entzuteko gordetzen.",
  "offline.saveFailed":
    "Ezin izan da fitxategia lineaz kanpo entzuteko gorde.",
  "offline.allAction": "Egin ezazu erabilgarri konexiorik gabe",
  "offline.allPartial": "Egin erabilgarri ({saved}/{total})",
  "offline.allRunning": "Gordetzen ({saved}/{total})…",
  "offline.allAria": "Egin itzazu erabilgarri konexiorik gabe falta diren elementuak ({count})",
  "offline.allMissingOne": "1 element falta deskargatzea",
  "offline.allMissingMany": "{count} element falta dira deskargatzeko",
  "offline.allQuota": "Ez dago leku nahikorik gailuan. Konexiorik gabeko kopia gelditu da.",
  "offline.allFinishedOne": "1 element gorde da konexiorik gabeko erabilerarako",
  "offline.allFinishedMany": "{count} element gorde dira konexiorik gabeko erabilerarako",
  "offline.allFailedOne": "Ezin izan da 1 element gorde",
  "offline.allFailedMany": "Ezin izan dira {count} element gorde",
  "offline.available": "Lineaz kanpo erabilgarri",
  "offline.savingProgress":
    "Fitxategia zatitan bidaltzen ari da… {percent} %",
  "offline.savingAction":
    "{action} lineaz kanpo gordetzen ari da",
  "offline.saveAction": "Gorde lineaz kanpo {action}",
  "offline.saveFailedTitle":
    "Ezin izan da «{title}» gorde lineaz kanpo {action}.",
  "offline.saveFailedGeneric":
    "Ezin izan da fitxategia gorde lineaz kanpo {action}.",
  "offline.actionWatch": "ikusteko",
  "offline.actionListen": "entzuteko",

  // ── dates.* ───────────────────────────────────────────────────────────────
  "dates.today": "Gaur",
  "dates.yesterday": "Atzo",
  "dates.noDate": "Datarik gabe",

  // ── errors.* ──────────────────────────────────────────────────────────────
  "errors.appLoadTitle": "Ezin izan da aplikazioa kargatu",
  "errors.appLoadBody":
    "Ustekabeko errore bat gertatu da Vidfetch abiaraztean. Kargatu orria berriro saiatzeko.",
  "errors.unknown": "Errore ezezaguna",

  // ── status.* ──────────────────────────────────────────────────────────────
  "status.queued": "Zain",
  "status.resolving": "Ebazten",
  "status.fetchingInformation": "Informazioa lortzen",
  "status.downloading": "Prestatzen",
  "status.processing": "Prozesatzen",
  "status.ready": "Prest",
  "status.partial": "Partziala",
  "status.completed": "Osatuta",
  "status.failed": "Huts egin du",
  "status.cancelled": "Bertan behera utzita",
  "status.pending": "Deskargatu gabe",
  "status.downloaded": "Deskargatuta",
  "status.missing": "Fitxategia ez da aurkitu",
  "status.unknown": "Egoera ezezaguna",

  // ── format.* ──────────────────────────────────────────────────────────────
  "format.min": "Gutxienekoa",
  "format.normal": "Normala · 720p",
  "format.max": "Gehienekoa",
  "format.music": "Musika (MP3 320)",
  "format.qualityAria": "Deskarga-kalitatea: {quality}",

  // ── info.* ────────────────────────────────────────────────────────────────
  "info.playlist": "Erreprodukzio-zerrenda",
  "info.video": "Bideoa",
  "info.videoCountOne": "{count} bideo",
  "info.videoCountMany": "{count} bideo",
  "info.songCountOne": "{count} abesti",
  "info.songCountMany": "{count} abesti",
  "info.format": "Formatua",
  "info.embedSubs": "Txertatu azpitituluak eskuragarri badaude",
  "info.starting": "Hasten…",
  "info.downloadPlaylist": "Deskargatu erreprodukzio-zerrenda",
  "info.download": "Deskargatu",

  // ── job.* ─────────────────────────────────────────────────────────────────
  "job.untitled": "Izenik gabeko elementua",
  "job.playlistPrefix": "Erreprodukzio-zerrenda · ",
  "job.playlistItemPrefix": "Zerrendatik · ",
  "job.videoOf": "Bideoa {index}/{total}",
  "job.songOf": "Abestia {index}/{total}",
  "job.cancelAria": "Bertan behera utzi {title} prestatzea",
  "job.cancel": "Bertan behera utzi",
  "job.cancelling": "Bertan behera uzten…",
  "job.preparing": "Fitxategia zerbitzarian prestatzen ari da…",
  "job.progressAria": "{title} prestatzeko aurrerapena",
  "job.itemProgressAria": "{index}. bideoaren aurrerapena",
  "job.songProgressAria": "{index}. abestiaren aurrerapena",
  "job.etaRemaining": "{eta} falta dira",
  "job.failed": "Ezin izan da fitxategia prestatu.",
  "job.cancelledHint": "Deskarga bertan behera utzita. Berriro saia dezakezu edo ezaba dezakezu.",
  "job.retryAria": "Saiatu berriro: {title}",
  "job.retrying": "Berriro saiatzen…",
  "job.deleteAria": "Ezabatu: {title}",
  "job.deleting": "Ezabatzen…",
  "job.playlistTally": "{ready}/{total}",
  "job.playlistTallyAria": "{ready}/{total} elementu prest",
  "job.openPlaylist": "Ireki erreprodukzio-zerrenda",
  "job.showItems": "Erakutsi elementuak",
  "job.hideItems": "Ezkutatu elementuak",
  "job.itemsLoading": "Elementuak kargatzen…",
  "job.itemsFailed": "Ezin izan dira zerrendako elementuak kargatu.",
  "job.itemsEmpty": "Zerrenda honek ez du elementurik.",
  "job.retryItemAria": "Saiatu berriro: {title}",

  // ── progress.* ────────────────────────────────────────────────────────────
  "progress.label": "Aurrerapena",
  "progress.inProgress": "Abian",

  // ── search.* ──────────────────────────────────────────────────────────────
  "search.submit": "Bilatu",
  "search.fieldLabel": "Bilatu bideo bat edo itsatsi esteka bat",
  "search.openLink": "Ireki esteka",
  "search.resultCount": "{count} emaitza",
  "search.resultCountOne": "Emaitza 1",
  "search.empty": "Ez dago emaitzarik «{query}» -(r)entzat",
  "search.emptyHint": "Itsatsi esteka ezagutzen baduzu.",
  "search.gaveUp":
    "Ezin izan dira YouTube-ko abestiak lortu. Saiatu berriro geroago edo itsatsi esteka.",
  "search.backToResults": "Itzuli emaitzetara",
  "search.previewNote":
    "YouTube-ren erreproduzitzailearen aurrebista. Pantaila blokeatzean edo aplikazioa ixten denean gelditzen da.",
  "search.previewBlocked": "Bideo honek ez du aurrebistarik onartzen.",
  "search.openOnYouTube": "Ireki YouTuben",
  "search.previewAria": "{title} aurrebista erreproduzitu",
  "search.alreadyDownloading": "Deskargatzen",
  "search.untitled": "Izenbururik gabe",
  "search.loading": "Bilatzen…",
  "search.retry": "Saiatu berriro",

  // ── url.* ─────────────────────────────────────────────────────────────────
  "url.required":
    "Sartu bideo edo erreprodukzio-zerrenda baten URLa.",
  "url.invalid": "Sartu baliozko http(s) URLa.",
  "url.label": "Bideo edo erreprodukzio-zerrendaren URLa",
  "url.placeholder": "Itsatsi bideo edo erreprodukzio-zerrenda baten URLa",
  "url.submit": "Lortu informazioa",

  // ── transfers.* ───────────────────────────────────────────────────────────
  "transfers.queued": "Zain",
  "transfers.sending": "Fitxategia zatitan bidaltzen ari da…",
  "transfers.completed": "Transferentzia osatuta",
  "transfers.failedSend": "Ezin izan da fitxategia bidali.",
  "transfers.cancelled": "Transferentzia bertan behera utzita.",
  "transfers.aborted": "Transferentzia bertan behera utzi da.",
  "transfers.defaultTitle": "Fitxategia",
  "transfers.prepareFailed":
    "Ezin izan da fitxategia deskargatzeko prestatu.",
  "transfers.incomplete":
    "Transferentzia amaierara iritsi aurretik eten da.",
  "transfers.empty": "Jasotako fitxategia hutsik dago.",
  "transfers.bytesOf": "{received} / {total}",
  "transfers.summary": "Fitxategiak {completed}/{total} · {percent} %",
  "transfers.panelTitle": "Gailurako transferentziak",
  "transfers.panelProgress": "Transferentzien aurrerapena",
  "transfers.destinationOffline": "Lineaz kanpoko erabilerarako",
  "transfers.destinationDevice": "Gailurako fitxategia",
  "transfers.cancelAria": "Bertan behera utzi transferentzia",
  "transfers.retry": "Berreskuratu",
  "transfers.retryAria": "Berreskuratu transferentzia",
  "transfers.dismiss": "Baztertu transferentzia",
  "transfers.progressAria":
    "«{title}» transferentziaren aurrerapena",
  "transfers.inlineQueued": "Fitxategia bidaltzeko zain…",
  "transfers.inlineSending":
    "Fitxategia zatitan bidaltzen ari da… {bytes}",

  // ── downloads.* ───────────────────────────────────────────────────────────
  "downloads.loadFailed": "Ezin izan dira deskargak kargatu.",

  // ── media.* ───────────────────────────────────────────────────────────────
  "media.openFailed": "Ezin izan da multimedia fitxategia ireki.",

  // ── api.* ─────────────────────────────────────────────────────────────────
  "api.network": "Ez dago konexiorik zerbitzariarekin.",
  "api.offlineUnavailable":
    "Ekintza honek konexioa behar du. Saiatu berriro sareko konexioa berreskuratzean.",
  "api.requestFailed": "Eskaerak huts egin du ({status}).",
  "api.coverRead": "Ezin izan da irudia irakurri.",
  "api.coverTooLarge": "Irudiak 5 MiB-ko muga gainditzen du.",
  "api.coverTypeUnsupported":
    "Formatua ez da onartzen. Erabili JPEG, PNG edo WebP.",

  // ── userMenu.* ────────────────────────────────────────────────────────────
  "userMenu.account": "Kontua: {email}",
  "userMenu.roleAdmin": "Administrazioa",
  "userMenu.roleUser": "Erabiltzailea",
  "userMenu.switchAccount": "Aldatu kontua",

  // ── library.* ─────────────────────────────────────────────────────────────
  "library.songs": "Abestiak",
  "library.videos": "Bideoak",
  "library.albums": "Albumak",
  "library.artists": "Artistak",
  "library.songOne": "abesti",
  "library.songMany": "abesti",
  "library.videoOne": "bideo",
  "library.videoMany": "bideo",
  "library.loadingSongs": "Abestiak kargatzen…",
  "library.loadingVideos": "Bideoak kargatzen…",
  "library.loadFailedSongs": "Ezin izan dira abestiak kargatu.",
  "library.loadFailedVideos": "Ezin izan dira bideoak kargatu.",
  "library.emptyTitleSongs": "Oraindik ez dago abestirik",
  "library.emptyTitleVideos": "Oraindik ez dago bideorik",
  "library.emptyBodySongs":
    "Deskargatzen dituzun abestiak hemen agertuko dira.",
  "library.emptyBodyVideos":
    "Deskargatzen dituzun bideoak hemen agertuko dira.",
  "library.sortBy": "Ordenatu: {label}",
  "library.sortDownloaded": "Deskarga-data",
  "library.sortTitle": "Izenburua (A–Z)",
  "library.searchEmptyTitle": "Ez dago emaitzarik bilaketan",
  "library.searchEmptyBody":
    "Ez dago bilaketarekin bat datorren emaitzarik: «{query}». Probatu beste termino bat edo garbitu bilaketa.",
  "library.pageRange": "{from}–{to} / {total}",
  "library.removeTitle": "Kendu elementu hau?",
  "library.removeBodyPrefix": "Ezkutatuko da ",
  "library.removeBodySuffix":
    ", zure {items} zerrendatik. Partekatutako fitxategia ez da ezabatzen eta deskarga historialean gordetzen da.",
  "library.removed": "Liburutegitik kenduta",
  "library.removeFailed": "Ezin izan da ezabatu",
  "library.trackUpdated": "Abestia eguneratuta",
  "library.sectionAria": "Liburutegiaren atala",
  "library.searchActiveAria":
    "Bilatu liburutegian (aktiboa: «{query}»)",
  "library.searchAria": "Bilatu liburutegian",
  "library.searchPlaceholder": "Bilatu izenburu, artista edo albumaren arabera",
  "library.closeSearch": "Itxi bilaketa",

  // ── playlists.* ───────────────────────────────────────────────────────────
  "playlists.curated": "Nire zerrendak",
  "playlists.create": "Sortu zerrenda bat",
  "playlists.loadingCurated": "Zure zerrendak kargatzen…",
  "playlists.emptyTitle": "Oraindik ez dago zerrendarik",
  "playlists.emptyBody":
    "Sortu zerrenda bat abestiak nahi duzun ordenan elkartzeko.",
  "playlists.shared": "Nirekin partekatuak",
  "playlists.loadCuratedFailed": "Ezin izan dira zure zerrendak kargatu.",
  "playlists.loadSharedFailed":
    "Ezin izan dira zurekin partekatutako zerrendak kargatu.",
  "playlists.created": "«{name}» sortuta",
  "playlists.sharedBy": "{owner}(e)k partekatuta",
  "playlists.otherUser": "beste erabiltzaile batek",

  // ── playlistDialog.* ──────────────────────────────────────────────────────
  "playlistDialog.editTitle": "Editatu zerrenda",
  "playlistDialog.createTitle": "Sortu zerrenda bat",
  "playlistDialog.editBody": "Eguneratu izena eta deskribapena.",
  "playlistDialog.createBody":
    "Eman izen bat zerrendari. Ondoren abestiak gehi ditzakezu.",
  "playlistDialog.name": "Izena",
  "playlistDialog.description": "Deskribapena (aukerakoa)",
  "playlistDialog.portrait": "Azala",
  "playlistDialog.choosePortrait": "Aukeratu irudi bat",
  "playlistDialog.changePortrait": "Aldatu irudia",
  "playlistDialog.removePortrait": "Kendu irudia",
  "playlistDialog.nameRequired": "Zerrendak izen bat behar du.",
  "playlistDialog.descriptionTooLong":
    "Deskribapenak ezin ditu {max} karaktere baino gehiago izan.",
  "playlistDialog.saveFailed":
    "Ezin izan da erreprodukzio-zerrenda gorde.",

  // ── groupEdit.* ───────────────────────────────────────────────────────────
  "groupEdit.albumTitle": "Editatu albuma",
  "groupEdit.groupTitle": "Editatu taldea",
  "groupEdit.applies": "Aldaketa {count} abestiri aplikatuko zaie.",
  "groupEdit.artistOptionalNote": "Artista aukerakoa da.",
  "groupEdit.albumRequired": "Albumak izen bat behar du.",
  "groupEdit.artistRequired": "Artistak izen bat behar du.",
  "groupEdit.partialFailed":
    "Ezin izan dira {failed} / {total} abesti gorde. Saiatu berriro.",
  "groupEdit.saveFailed": "Ezin izan dira taldearen aldaketak gorde.",
  "groupEdit.album": "Albuma",
  "groupEdit.artistOptional": "Artista (aukerakoa)",
  "groupEdit.artist": "Artista",

  // ── admin.* ───────────────────────────────────────────────────────────────
  "admin.title": "Erabiltzaileak",
  "admin.subtitle":
    "Onartu edo baliogabetu kontuen sarbidea. Aldaketak berehala aplikatzen dira zerbitzarian.",
  "admin.refresh": "Eguneratu",
  "admin.loading": "Erabiltzaileak kargatzen…",
  "admin.emptyTitle": "Oraindik ez dago erabiltzailerik",
  "admin.emptyBody":
    "Norbait kontu bat sortzen duenean, hemen agertuko da onartzeko.",
  "admin.summary": "{total} erabiltzaile · {pending} onarpenaren zain",
  "admin.approved": "Onartuta",
  "admin.pending": "Zain",
  "admin.admin": "Administratzailea",
  "admin.user": "Erabiltzailea",
  "admin.self": "Zu",
  "admin.approvedAt": "Onartuta: {date}",
  "admin.createdAt": "Sortuta: {date}",
  "admin.resetPassword": "Berrezarri pasahitza",
  "admin.resetSelfTitle":
    "Erabili Ezarpenak zure pasahitza aldatzeko",
  "admin.revoke": "Baliogabetu",
  "admin.revokeSelfTitle": "Ezin duzu zeure kontua baliogabetu",
  "admin.approve": "Onartu",
  "admin.accessApproved": "{email}(e)ren sarbidea onartuta",
  "admin.accessRevoked": "{email}(e)ren sarbidea baliogabetuta",
  "admin.loadFailed": "Ezin izan da zerrenda kargatu.",
  "admin.updateFailed": "Ezin izan da erabiltzailea eguneratu.",
  "admin.noEmail": "(postarik gabe)",
  "admin.passwordReset": "Pasahitza berrezarrita: {email}",

  // ── adminReset.* ──────────────────────────────────────────────────────────
  "adminReset.titleReset": "Berrezarri pasahitza",
  "adminReset.titleDone": "Pasahitza berrezarrita",
  "adminReset.descriptionReset":
    "{email}(e)ren pasahitza berrezartzen ari zara. Bere saio guztiak itxi beharko dira.",
  "adminReset.descriptionDone":
    "{email}(e)ren aldi baterako pasahitza behin bakarrik erakusten da.",
  "adminReset.temporaryPassword": "Aldi baterako pasahitza",
  "adminReset.generate": "Sortu",
  "adminReset.generateHelp": "Sortu aldi baterako pasahitz sendoa.",
  "adminReset.generateFailed":
    "Nabigatzaile honek ezin du pasahitz segururik sortu. Idatzi bat eskuz.",
  "adminReset.fieldHint":
    "{min} eta {max} karaktere artean. Sortutako pasahitzak {generated} ditu.",
  "adminReset.minError":
    "Pasahitzak gutxienez {min} karaktere izan behar ditu.",
  "adminReset.maxError":
    "Pasahitzak ezin ditu {max} karaktere baino gehiago izan.",
  "adminReset.resetFailed": "Ezin izan da pasahitza berrezarri.",
  "adminReset.copy": "Kopiatu",
  "adminReset.copied": "Kopiatuta",
  "adminReset.copyAria": "Kopiatu pasahitza",
  "adminReset.copyFailed":
    "Ezin izan da automatikoki kopiatu. Hautatu pasahitza eta kopiatu eskuz.",
  "adminReset.warningOneTime":
    "Ez da berriro erakutsiko. Gorde orain leku seguru batean.",
  "adminReset.warningSessionsPrefix": "Berrezartzean, ",
  "adminReset.warningSessionsBold": "saio guztiak",
  "adminReset.warningSessionsSuffix":
    " itxiko dira kontu honetan. Pasahitza behin bakarrik erakutsiko da.",
  "adminReset.resetting": "Berrezartzen…",
  "adminReset.resetAction": "Berrezarri pasahitza",

  // ── addToPlaylist.* ───────────────────────────────────────────────────────
  "addToPlaylist.title": "Gehitu zerrenda bati",
  "addToPlaylist.untitled": "Izenik gabeko abestia",
  "addToPlaylist.loading": "Zerrendak kargatzen…",
  "addToPlaylist.listAria": "Nire zerrendak",
  "addToPlaylist.empty":
    "Oraindik ez duzu erreprodukzio-zerrendarik. Sortu bat behean.",
  "addToPlaylist.loadFailed": "Ezin izan dira zerrendak kargatu.",
  "addToPlaylist.addFailed": "Ezin izan da abestia gehitu.",
  "addToPlaylist.alreadyThere":
    "«{track}» jada «{playlist}» zerrendan zegoen",
  "addToPlaylist.added": "«{track}» «{playlist}» zerrendari gehituta",
  "addToPlaylist.nameLabel": "Zerrendaren izena",
  "addToPlaylist.createAndAdd": "Sortu eta gehitu",
  "addToPlaylist.createFailed":
    "Ezin izan da erreprodukzio-zerrenda sortu.",
  "addToPlaylist.createAddFailed":
    "Zerrenda sortu da, baina ezin izan da abestia gehitu.",
  "addToPlaylist.createAddFailedWith":
    "Zerrenda sortu da, baina ezin izan da abestia gehitu: {message}",

  // ── share.* ───────────────────────────────────────────────────────────────
  "share.title": "Partekatu zerrenda",
  "share.description":
    "Gonbidatuek abestiak entzun eta deskarga ditzakete, baina ezin dute zerrenda editatu.",
  "share.share": "Partekatu",
  "share.emailRequired": "Idatzi pertsonaren helbide elektronikoa.",
  "share.emailInvalid": "Idatzi baliozko helbide elektroniko bat.",
  "share.loadFailed": "Ezin izan da hartzaileen zerrenda kargatu.",
  "share.sharedWith": "Zerrenda {email} erabiltzailearekin partekatuta",
  "share.failed": "Ezin izan da zerrenda helbide honekin partekatu.",
  "share.accessRevoked": "{email}(e)ren sarbidea kenduta",
  "share.revokeFailed": "Ezin izan da pertsona honen sarbidea kendu.",
  "share.recipients": "Sarbidea dutenak",
  "share.loadingRecipients": "Hartzaileak kargatzen…",
  "share.noShares": "Oraindik ez duzu zerrenda hau inorekin partekatu.",
  "share.readOnly": "Irakurtzeko soilik",
  "share.revokeAria": "Kendu {email}(e)ri sarbidea",

  // ── track.* ───────────────────────────────────────────────────────────────
  "track.editTitle": "Editatu xehetasunak",
  "track.untitled": "Izenik gabeko abestia",
  "track.cover": "Azala",
  "track.coverHint": "JPEG, PNG edo WebP · gehienez 5 MiB",
  "track.chooseImage": "Hautatu irudi bat",
  "track.chooseCoverAria": "Hautatu azaleko irudi bat",
  "track.discardImage": "Baztertu irudia",
  "track.restoreCover": "Berreskuratu azala",
  "track.removeCover": "Kendu azala",
  "track.titleLabel": "Izenburua",
  "track.artist": "Artista",
  "track.album": "Albuma",
  "track.formatUnsupported":
    "Formatua ez da onartzen ({type}). Erabili JPEG, PNG edo WebP.",
  "track.unknownFormat": "ezezaguna",
  "track.saveFailed": "Ezin izan dira abestiaren aldaketak gorde.",

  // ── artists.* ─────────────────────────────────────────────────────────────
  "artists.unknownArtist": "Artista ezezaguna",
  "artists.unknownAlbum": "Album ezezaguna",
  "artists.groupBy": "Taldekatu musika",
  "artists.backToArtists": "Itzuli artistetara",
  "artists.backToAlbums": "Itzuli albumetara",
  "artists.editAlbum": "Editatu albuma",
  "artists.editGroup": "Editatu taldea",
  "artists.emptyTitle": "Oraindik ez dago artistarik edo albumik",
  "artists.emptyBody":
    "Deskargatutako abestiak hemen agertuko dira, artistaren eta albumaren arabera taldekatuta.",
  "artists.loading": "Musika kargatzen…",
  "artists.loadFailed": "Ezin izan dira abestiak kargatu.",
  "artists.applied": "Aldaketak aplikatuta",

  // ── playlistAdd.* ─────────────────────────────────────────────────────────
  "playlistAdd.title": "Gehitu abestiak",
  "playlistAdd.addFailed": "Ezin izan da abestia zerrendari gehitu",
  "playlistAdd.removeFailed": "Ezin izan da abestia zerrendatik kendu",
  "playlistAdd.loading": "Zerrenda kargatzen…",
  "playlistAdd.searchLabel": "Bilatu abestiak",
  "playlistAdd.filterAll": "Guztiak",
  "playlistAdd.filterImages": "Irudiak",
  "playlistAdd.notFoundTitle": "Ez da erreprodukzio-zerrenda aurkitu",
  "playlistAdd.emptyLibraryTitle":
    "Oraindik ez dago abestirik liburutegian",
  "playlistAdd.emptyLibraryBody":
    "Deskargatu bideoak edo audioa Hasieratik eta hemen agertuko dira zerrendari gehitzeko.",
  "playlistAdd.goHome": "Joan Hasierara",
  "playlistAdd.emptyFilterTitle": "Hemen ez dago ezer",
  "playlistAdd.emptyFilterBody":
    "Probatu beste iragazki bat liburutegiko abesti gehiago ikusteko.",
  "playlistAdd.addAria": "Gehitu zerrendari",
  "playlistAdd.removeAria": "Kendu zerrendatik",

  // ── playlistDetail.* ──────────────────────────────────────────────────────
  "playlistDetail.loadFailed":
    "Ezin izan da erreprodukzio-zerrenda kargatu.",
  "playlistDetail.offlineTitle":
    "Erreprodukzio-zerrenda hau ez dago erabilgarri lineaz kanpo",
  "playlistDetail.notFoundTitle": "Ez da erreprodukzio-zerrenda aurkitu",
  "playlistDetail.offlineBody":
    "Ireki zerrenda hau behin konexioarekin, bere datuak gailuan gorde daitezen.",
  "playlistDetail.notFoundBody":
    "Erreprodukzio-zerrenda hau ez da existitzen.",
  "playlistDetail.deleteAria": "Ezabatu erreprodukzio-zerrenda",
  "playlistDetail.downloaded": "{ready} / {total} deskargatuta",
  "playlistDetail.failedCount": " · {count} huts",
  "playlistDetail.progress":
    "Erreprodukzio-zerrendaren prestaketaren aurrerapena",
  "playlistDetail.zipAria":
    "Deskargatu erreprodukzio-zerrenda ZIP gisa",
  "playlistDetail.loading": "Erreprodukzio-zerrenda kargatzen…",
  "playlistDetail.noItemsFailedTitle":
    "Ez dago deskargatutako elementurik",
  "playlistDetail.noItemsTitle": "Ez dago erakusteko elementurik",
  "playlistDetail.noItemsFailedBody":
    "Osatu ez ziren deskargak Hasieran agertzen dira, «Huts egindako deskargak» atalean.",
  "playlistDetail.noItemsBody":
    "Erreprodukzio-zerrenda honek ez du oraindik deskargatzeko elementurik.",
  "playlistDetail.failedSummaryOne":
    "{count} elementu ezin izan da deskargatu. Ikusi «Huts egindako deskargak» Hasieran.",
  "playlistDetail.failedSummaryMany":
    "{count} elementu ezin izan dira deskargatu. Ikusi «Huts egindako deskargak» Hasieran.",
  "playlistDetail.confirmDeleteTitle":
    "Erreprodukzio-zerrenda ezabatu nahi duzu?",
  "playlistDetail.confirmDeletePrefix": "Ezabatuko da ",
  "playlistDetail.confirmDeleteSuffix":
    " eta bere elementuak. Partekatutako multimedia fitxategiak ez dira ezabatzen eta deskargak historialean gordetzen dira.",
  "playlistDetail.deleted": "Erreprodukzio-zerrenda ezabatuta",
  "playlistDetail.deleteFailed":
    "Ezin izan da erreprodukzio-zerrenda ezabatu",
  "playlistDetail.zipFailed": "Ezin izan da ZIPa deskargatu",
  "playlistDetail.retryDownload": "Deskargatu berriro",

  // ── userPlaylist.* ────────────────────────────────────────────────────────
  "userPlaylist.updated": "Erreprodukzio-zerrenda eguneratuta",
  "userPlaylist.removedTrack": "Abestia zerrendatik kenduta",
  "userPlaylist.removeFailed": "Ezin izan da abestia zerrendatik kendu",
  "userPlaylist.orderFailed": "Ezin izan da zerrendaren ordena gorde",
  "userPlaylist.options": "Zerrendaren aukerak",
  "userPlaylist.delete": "Ezabatu zerrenda",
"userPlaylist.removeFromMine": "Kendu nire zerrendetatik",
"userPlaylist.confirmRemoveTitle": "Zerrenda hau kendu nahi duzu?",
"userPlaylist.confirmRemoveBody": "Zure zerrendetatik soilik desagertuko da; besteek mantendu egingo dute.",
  "userPlaylist.emptyTitle": "Zerrenda hau hutsik dago",
  "userPlaylist.emptyOwnerBody":
    "Gehitu abestiak zure liburutegitik ordenan entzuten hasteko.",
  "userPlaylist.emptyOtherBody":
    "Jabeak ez du oraindik abestirik gehitu.",
  "userPlaylist.confirmDeleteSuffix":
    "Abestiak zure liburutegian jarraitzen dute; partekatutako multimedia fitxategiak ez dira ezabatzen.",
  "userPlaylist.deleting": "Ezabatzen…",
  "userPlaylist.moveUp": "Mugitu gora",
  "userPlaylist.moveDown": "Mugitu behera",
  "userPlaylist.removeFromPlaylist": "Kendu zerrendatik",

  // ── help.* ────────────────────────────────────────────────────────────────
  "help.title": "Laguntza",
  "help.intro":
    "Hemen aurkituko duzu nola instalatu Vidfetch web-aplikazio gisa eta nola deskargatu musika eta bideoak eskura izateko.",
  "help.sectionAria": "Laguntzaren atala",
  "help.install": "Instalazioa",
  "help.download": "Nola deskargatu",
  "help.installWeb": "Instalatu Vidfetch web-aplikazio gisa",
  "help.installIntro":
    "Vidfetch nabigatzailetik instalatzen da. Ez da aplikazio-dendaren beharrik: instalatuta, leiho propioan irekitzen da eta lineaz kanpo ere funtzionatzen jarraitzen du.",
  "help.chooseDevice": "Aukeratu zure gailua",
  "help.chooseDeviceHelp":
    "Urratsak nabigatzailearen eta sistema eragilearen arabera aldatzen dira.",
  "help.deviceAria": "Vidfetch instalatzeko gailua",
  "help.platformAndroid": "Android",
  "help.platformIphone": "iPhone",
  "help.platformDesktop": "Mahaigaina",
  "help.tipsTitle": "Hasi aurretik",
  "help.tip1":
    "Android eta mahaigaina: Chromium nabigatzaile eguneratu bat behar da (Chrome, Edge edo Brave).",
  "help.tip2":
    "iPhone eta iPad: Safari behar da; beste nabigatzaileek ez dute aplikazioa instalatzeko aukerarik ematen.",
  "help.tip3":
    "Instalatuta, modu autonomaan irekitzen da, nabigatzailearen barra gabe.",
  "help.tip4":
    "Lineaz kanpoko erabilerarako gordetako liburutegia eskaintzen jarraitzen du lineaz kanpo.",
  "help.androidHeading": "Android Chrome-rekin",
  "help.androidSummary":
    "Chromium nabigatzaile bat behar da, hala nola Chrome, Edge edo Brave. Menua pixka bat alda daiteke nabigatzailearen arabera.",
  "help.androidStep1Title": "Ireki Vidfetch Chrome-n",
  "help.androidStep1Detail":
    "Hasi saioa erabili nahi duzun kontuarekin.",
  "help.androidStep2Title": "Sakatu hiru puntuko menua",
  "help.androidStep2Detail":
    "Nabigatzailearen goiko eskuineko izkinan dago.",
  "help.androidStep3Title":
    "Aukeratu «Gehitu hasierako pantailan» edo «Instalatu aplikazioa»",
  "help.androidStep3Detail":
    "Testu zehatza nabigatzailearen bertsioaren araberakoa da.",
  "help.androidStep4Title": "Berretsi instalazioa",
  "help.androidStep4Detail":
    "Vidfetch-en ikonoa hasierako pantailan agertuko da.",
  "help.androidNote":
    "Instalatu ondoren, aplikazioa leiho propioan irekitzen da eta lineaz kanpo gordetako abestiak erabilgarri jarraitzen dute.",
  "help.iphoneHeading": "iPhone Safari-rekin",
  "help.iphoneSummary":
    "iPhone-n, instalazioak Safari-rekin bakarrik funtzionatzen du; beste nabigatzaileek ez dute aukera hau eskaintzen.",
  "help.iphoneStep1Title": "Ireki Vidfetch Safari-n",
  "help.iphoneStep1Detail":
    "Ziurtatu erabili nahi duzun kontuarekin zaudela.",
  "help.iphoneStep2Title": "Sakatu Partekatu botoia",
  "help.iphoneStep2Detail":
    "Beheko barran dagoen gezi bat duen karratuaren ikonoa da.",
  "help.iphoneStep3Title": "Aukeratu «Gehitu hasierako pantailan»",
  "help.iphoneStep3Detail":
    "Beharbada ekintzen zerrendan mugitu beharko duzu.",
  "help.iphoneStep4Title": "Berretsi «Gehitu»-rekin",
  "help.iphoneStep4Detail":
    "Vidfetch-en ikonoa hasierako pantailan agertuko da.",
  "help.iphoneNote":
    "Gehitu ondoren, aplikazioa modu autonomaan irekitzen da, nabigatzailearen barra gabe, eta lineaz kanpo gordetako abestiak erabilgarri jarraitzen dute.",
  "help.desktopHeading": "Mahaigaina Chrome edo Edge-rekin",
  "help.desktopSummary":
    "Instalagarriak diren web-aplikazioak onartzen dituen Chromium nabigatzaile bat behar da, hala nola Chrome edo Edge.",
  "help.desktopStep1Title": "Ireki Vidfetch Chrome edo Edge-n",
  "help.desktopStep1Detail":
    "Beste Chromium nabigatzaile eguneratu batzuetan ere funtzionatzen du.",
  "help.desktopStep2Title":
    "Erabili helbide-barran instalatzeko ikonoa",
  "help.desktopStep2Detail":
    "Ez baduzu ikusten, ireki nabigatzailearen menua eta aukeratu «Instalatu Vidfetch».",
  "help.desktopStep3Title": "Berretsi instalazioa",
  "help.desktopStep3Detail":
    "Leiho propioa eta ordenagailuko aplikazioen menuan sarrera bat sortuko dira.",
  "help.desktopNote":
    "Instalatutako leihoak aplikazio independente gisa funtzionatzen du eta lineaz kanpo gordetako liburutegirako sarbidea mantentzen du.",
  "help.downloadTitle": "Nola deskargatu",
  "help.downloadIntro":
    "Deskargak beti Hasieratik hasten dira. Amaitzean, fitxategiak automatikoki gehitzen dira Liburutegian.",
  "help.downloadStep1Title": "Ireki Hasiera eta itsatsi esteka",
  "help.downloadStep1Detail":
    "Kopiatu bideo edo YouTube-ko erreprodukzio-zerrenda baten helbidea eta itsatsi Hasierako eremuan. Sakatu kontsultaren botoia zer deskarga daitekeen ikusteko.",
  "help.downloadStep2Title": "Aukeratu kalitatea",
  "help.downloadStep2Detail":
    "Kalitate-menuan aukeratu «Gutxienekoa» (480p arte; behar izanez gero, altuera txikiagoetara jaisten da), «Normala» (720p arte, behar izanez gero altuera txikiagoetara ere jaisten dena) edo «Gehienekoa» (eskuragarri dagoen kalitate onena). Kalitate-menua beti «Musika (MP3 320)» aukeran irekitzen da, eta hori da lehenetsia; soinua soilik duten iturburuetarako aukera bakarra da; zerbitzariak soinua MP3ra bihurtu ezin badu, jatorrizko audio-fitxategia bidaltzen du. Zerbitzariak aukeratutako bideo-kalitatea eman ezin badu, aurkitzen duen fluxurik onena hartzen du automatikoki, beraz kalitate bat aukeratzeak ez du inoiz deskarga blokeatzen. Bideoak azpitituluak onartzen baditu eta nahi badituzu, aktibatu «Txertatu azpitituluak eskuragarri badaude» deskargatu aurretik.",
  "help.downloadStep3Title": "Hasi deskarga",
  "help.downloadStep3Detail":
    "Elementu bakoitzaren aurrerapena Hasieran erakusten da. Aplikazioaren gainerako ataletan nabiga dezakezu deskargak jarraitzen duen bitartean. Fitxategia zerbitzarian dagoenean, zatitan bidaltzen da gailura eta aplikazioak transferentziaren abiadura duen aurrerapen-barra erakusten du.",
  "help.libraryTitle": "Non agertzen den bakoitza",
  "help.library1":
    "Liburutegian, Abestiak eta Bideoak atalek deskargatutako fitxategiak erakusten dituzte.",
  "help.library2":
    "Albumek eta artistek deskargatutako abestiak automatikoki taldekatzen dituzte, baita YouTube-ko zerrenda batekoak ere.",
  "help.library3":
    "Deskargaren aurrerapena eta erroreak Hasieran geratzen dira; ez dira Liburutegian agertzen.",
  "help.failedNote":
    "Huts egindako elementuak edo bideo pribatuak ez dira inoiz Liburutegira iristen. Hasierako «Huts egindako deskargak» atalean soilik agertzen dira, eta han berriro saia zaitezke edo utzi bertan behera.",
  "help.offlineTitle": "Entzun lineaz kanpo",
  "help.offlineStep1Title": "Sakatu hodeiaren ikonoa",
  "help.offlineStep1Detail":
    "Liburutegiko abesti edo bideo bakoitzean, hodeiaren kontrolak gailuan kopia bat gordetzen du.",
  "help.offlineStep2Title": "Itxaron egiaztapen-marka",
  "help.offlineStep2Detail":
    "Hodeia marka berde bihurtzen denean, fitxategia lineaz kanpo erreproduzi daiteke, modu hegazkinan ere bai.",

  // ── player.* ──────────────────────────────────────────────────────────────
  "player.unknownArtist": "Artista ezezaguna",
  "player.pickSong": "Aukeratu abesti bat entzuten hasteko",
  "player.previous": "Aurreko abestia",
  "player.next": "Hurrengo abestia",
  "player.shuffle": "Ausazko ordena aktibatu edo desaktibatu",
  "player.seek": "Erreprodukzioaren posizioa",
  "player.positionOf": "{position} / {duration}",
  "player.minimize": "Minimizatu erreproduzigailua",
  "player.expand": "Ireki erreproduzigailua pantaila osoan",
  "player.label": "Erreproduzigailua",
  "player.nothingPlaying": "Ez da ezer erreproduzitzen",
  "player.volume": "Bolumena",
  "player.close": "Itxi erreproduzigailua",
  "nowPlaying.aria": "Orain jotzen",
  "nowPlaying.playing": "Erreproduzitzen ari da",
  "video.label": "Bideo-erreproduzigailua",
  "video.previous": "Aurreko bideoa",
  "video.next": "Hurrengo bideoa",
  "video.minimize": "Minimizatu",
  "video.maximize": "Maximizatu",
  "video.close": "Itxi bideoa",
  "video.updated": "Xehetasunak eguneratuta",
} satisfies Record<MessageKey, string>;
