import type { MessageKey } from "./ca";

/**
 * Arabic catalog (Modern Standard Arabic, RTL). Typed against the Catalan
 * keys, so a missing or misspelled translation is a TypeScript error.
 */
export const ar = {
  // ── common.* ──────────────────────────────────────────────────────────────
  "common.appName": "Vidfetch",
  "common.loading": "جارٍ التحميل…",
  "common.loadingShort": "جارٍ التحميل…",
  "common.skipToContent": "انتقل إلى المحتوى",
  "common.retry": "أعد المحاولة",
  "common.reload": "أعد التحميل",
  "common.signOut": "تسجيل الخروج",
  "common.poweredBy": "مدعوم بواسطة yt-dlp",
  "common.notifications": "الإشعارات",
  "common.cancel": "إلغاء",
  "common.close": "إغلاق",
  "common.delete": "حذف",
  "common.save": "حفظ",
  "common.create": "إنشاء",
  "common.apply": "تطبيق",
  "common.done": "تم",
  "common.previous": "السابق",
  "common.next": "التالي",
  "common.moreActions": "مزيد من الإجراءات",
  "common.downloadFile": "تنزيل الملف",
  "common.editDetails": "تعديل التفاصيل",
  "common.play": "تشغيل",
  "common.pause": "إيقاف مؤقت",
  "common.audio": "صوت",
  "common.images": "صور",
  "common.file": "ملف",
  "common.nameTooLong": "لا يمكن أن يتجاوز الاسم {max} حرفًا.",

  // ── nav.* ─────────────────────────────────────────────────────────────────
  "nav.main": "التنقل الرئيسي",
  "nav.home": "تحميل",
  "nav.library": "المكتبة",
  "nav.playlists": "قوائم التشغيل",
  "nav.settings": "الإعدادات",
  "nav.help": "المساعدة",
  "nav.admin": "الإدارة",
  "nav.administration": "الإدارة",
  "nav.playlist": "قائمة تشغيل",
  "nav.importedPlaylist": "قائمة تشغيل مستوردة",
  "nav.addTracks": "أضف مقاطع",
  "nav.poweredBy": "يعمل بواسطة yt-dlp",

  // ── auth.* ────────────────────────────────────────────────────────────────
  "auth.signIn": "تسجيل الدخول",
  "auth.signUp": "إنشاء حساب",
  "auth.createAccount": "أنشئ الحساب",
  "auth.accessType": "نوع الوصول",
  "auth.email": "البريد الإلكتروني",
  "auth.password": "كلمة المرور",
  "auth.tagline": "مُنزِّل الفيديو والصوت الخاص بك",
  "auth.loginSubtitle":
    "استخدم بريدك الإلكتروني وكلمة المرور للمتابعة.",
  "auth.emailRequired": "أدخل بريدك الإلكتروني.",
  "auth.emailInvalid": "صيغة البريد الإلكتروني غير صالحة.",
  "auth.passwordRequired": "أدخل كلمة المرور.",
  "auth.passwordMin":
    "يجب أن تتكون كلمة المرور من {min} أحرف على الأقل.",
  "auth.passwordMinHint": "{min} أحرف على الأقل.",
  "auth.hidePassword": "إخفاء كلمة المرور",
  "auth.showPassword": "إظهار كلمة المرور",
  "auth.loginFailed":
    "تعذّر إكمال تسجيل الدخول. أعد المحاولة.",
  "auth.pendingNotice":
    "تبقى الحسابات الجديدة معلّقة حتى يوافق عليها أحد المسؤولين. بعد الموافقة، ستتمكن من تنزيل المحتوى.",
  "auth.termsNotice":
    "بالمتابعة، فإنك توافق على شروط الاستخدام وسياسة الخصوصية. نستخدم حسابك لتحديد هويتك فقط.",
  "auth.loadingAccount": "جارٍ تحميل حسابك…",
  "auth.loadingProfile": "جارٍ تحميل الملف الشخصي…",
  "auth.profileErrorTitle": "تعذّر تحميل ملفك الشخصي",
  "auth.serviceError": "لم تستجب الخدمة بشكل صحيح.",
  "auth.profileErrorBody":
    "تحقق من الاتصال وأعد المحاولة. إذا استمرت المشكلة، فسجّل الخروج ثم ادخل مرة أخرى.",
  "auth.notAuthorizedTitle": "وصول غير مصرّح به",
  "auth.notAuthorizedBody":
    "هذا القسم متاح للمسؤولين فقط. إذا كنت تعتقد أن هذا خطأ، فتواصل مع مسؤول التطبيق.",
  "auth.backHome": "العودة إلى الرئيسية",
  "auth.pendingTitle": "حساب بانتظار الموافقة",
  "auth.pendingBody":
    "تم إنشاء حسابك بنجاح، لكنه لا يملك صلاحية التنزيل بعد. يجب أن يوافق عليه أحد المسؤولين يدويًا.",
  "auth.pendingRefresh": "تحديث الحالة",
  "auth.pendingHelp":
    "إذا مضى وقت طويل وأنت تنتظر، فتواصل مع مسؤول التطبيق واذكر البريد الإلكتروني السابق.",
  "auth.errorInvalidCredentials":
    "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  "auth.errorEmailTaken":
    "يوجد حساب بهذا البريد الإلكتروني بالفعل.",
  "auth.errorWeakPassword":
    "كلمة المرور ضعيفة جدًا. استخدم 8 أحرف على الأقل.",
  "auth.errorInvalidEmail": "عنوان البريد الإلكتروني غير صالح.",
  "auth.errorSessionExpired":
    "انتهت الجلسة. سجّل الدخول مرة أخرى.",
  "auth.errorApprovalRequired":
    "لم تتم الموافقة على حسابك بعد.",
  "auth.errorAdminRequired": "يتطلب هذا الإجراء صلاحيات المسؤول.",
  "auth.errorInvalidRequest":
    "راجع البيانات المدخلة وأعد المحاولة.",
  "auth.errorUnexpected": "حدث خطأ غير متوقع.",

  // ── settings.* ────────────────────────────────────────────────────────────
  "settings.title": "التفضيلات",
  "settings.subtitle": "اضبط المظهر واللغة وأمان حسابك.",
  "settings.appearance": "المظهر",
  "settings.colorMode": "وضع الألوان",
  "settings.colorModeHelp":
    "يتبع «النظام» إعداد الجهاز؛ ويُلغي «الفاتح» و«الداكن» ذلك.",
  "settings.themeSystem": "النظام",
  "settings.themeLight": "فاتح",
  "settings.themeDark": "داكن",
  "settings.showingTheme": "يُعرض السمة {theme}.",
  "settings.language": "اللغة",
  "settings.languageLabel": "لغة الواجهة",
  "settings.languageHelp":
    "اختر لغة الواجهة. تُطبَّق فورًا وتُحفظ في هذا المتصفح.",
  "settings.languageChanged": "تم تغيير اللغة إلى {language}.",
  "settings.security": "الأمان",
  "settings.securityBody":
    "غيّر كلمة مرور حسابك. إذا أعاد المسؤول تعيين كلمة المرور، فاستبدل الكلمة المؤقتة هنا.",
  "settings.currentPassword": "كلمة المرور الحالية",
  "settings.newPassword": "كلمة المرور الجديدة",
  "settings.confirmPassword": "أعد إدخال كلمة المرور الجديدة",
  "settings.passwordHint": "بين {min} و{max} حرفًا.",
  "settings.currentRequired": "أدخل كلمة المرور الحالية.",
  "settings.newRequired": "أدخل كلمة مرور جديدة.",
  "settings.newMin":
    "يجب أن تتكون كلمة المرور الجديدة من {min} أحرف على الأقل.",
  "settings.newMax":
    "لا يمكن أن تتجاوز كلمة المرور الجديدة {max} حرفًا.",
  "settings.newSame": "يجب أن تختلف كلمة المرور الجديدة عن الحالية.",
  "settings.confirmRequired": "أعد إدخال كلمة المرور الجديدة.",
  "settings.confirmMismatch": "كلمتا المرور الجديدتان غير متطابقتين.",
  "settings.passwordUpdated": "تم تحديث كلمة المرور",
  "settings.passwordFailed":
    "تعذّر تغيير كلمة المرور. أعد المحاولة.",
  "settings.hideCurrent": "إخفاء كلمة المرور الحالية",
  "settings.showCurrent": "إظهار كلمة المرور الحالية",
  "settings.hideNew": "إخفاء كلمة المرور الجديدة",
  "settings.showNew": "إظهار كلمة المرور الجديدة",
  "settings.changing": "جارٍ التغيير…",
  "settings.changePassword": "تغيير كلمة المرور",

  // ── dashboard.* ───────────────────────────────────────────────────────────
  "dashboard.fetching": "جارٍ الحصول على المعلومات…",
  "dashboard.infoFailed": "تعذّر الحصول على المعلومات.",
  "dashboard.downloadStarted": "بدأ التنزيل",
  "dashboard.downloadFailed": "تعذّر بدء التنزيل",
  "dashboard.cancelFailed": "تعذّر إلغاء التنزيل",
  "dashboard.retryStarted": "أُعيدت محاولة التنزيل",
  "dashboard.retryFailed": "تعذّرت إعادة محاولة التنزيل",
  "dashboard.deleted": "حُذف التنزيل",
  "dashboard.deleteFailed": "تعذّر حذف التنزيل",
  "dashboard.emptyTitle": "لا يوجد شيء للمعاينة بعد",
  "dashboard.emptyBody":
    "الصق رابط فيديو أو قائمة تشغيل في الأعلى لمراجعة التفاصيل قبل التنزيل.",
  "dashboard.platforms": "المنصات المتوافقة",
  "dashboard.platformsHelp":
    "الصق رابطًا من أي من هذه المنصات، أو من أي موقع آخر متوافق مع yt-dlp، للبدء.",
  "dashboard.activeDownloads": "التنزيلات النشطة",
  "dashboard.noActive": "لا توجد تنزيلات نشطة.",
  "dashboard.failedDownloads": "تنزيلات فاشلة أو ملغاة",
  "dashboard.recentlyFinished": "اكتملت مؤخرًا",

  // ── offline.* ─────────────────────────────────────────────────────────────
  "offline.syncing": "جارٍ المزامنة…",
  "offline.offline": "لا يوجد اتصال",
  "offline.offlineCached": "لا يوجد اتصال · بيانات محفوظة",
  "offline.pendingOne": "{count} تغيير معلّق",
  "offline.pendingMany": "{count} تغييرات معلّقة",
  "offline.sync": "مزامنة",
  "offline.dismiss": "إخفاء الإشعار",
  "offline.queuedMutation":
    "حُفظ على الجهاز؛ ستتم المزامنة عند عودة الاتصال.",
  "offline.queueFull":
    "قائمة التغييرات دون اتصال ممتلئة (200 تغيير). اتصل بالمزامنة قبل إضافة المزيد.",
  "offline.syncFailed": "تعذّرت مزامنة التغييرات.",
  "offline.quotaExceeded":
    "لا توجد مساحة كافية على الجهاز لحفظ هذه الأغنية دون اتصال.",
  "offline.storageUnavailable":
    "هذا المتصفح لا يسمح بحفظ الوسائط للاستماع دون اتصال.",
  "offline.saveFailed": "تعذّر حفظ الملف للاستماع دون اتصال.",
  "offline.allAction": "اجعله متاحًا دون اتصال",
  "offline.allPartial": "اجعله متاحًا ({saved}/{total})",
  "offline.allRunning": "جارٍ الحفظ ({saved}/{total})…",
  "offline.allAria": "اجعل العناصر المتبقية متاحة دون اتصال ({count})",
  "offline.allMissingOne": "بقي عنصر واحد بحاجة إلى تنزيل",
  "offline.allMissingMany": "بقي {count} من العناصر بحاجة إلى تنزيل",
  "offline.allQuota": "لا توجد مساحة كافية على الجهاز. تم إيقاف النسخ دون اتصال.",
  "offline.allFinishedOne": "تم حفظ عنصر واحد للاستخدام دون اتصال",
  "offline.allFinishedMany": "تم حفظ {count} من العناصر للاستخدام دون اتصال",
  "offline.allFailedOne": "تعذّر حفظ عنصر واحد",
  "offline.allFailedMany": "تعذّر حفظ {count} من العناصر",
  "offline.available": "متاح دون اتصال",
  "offline.savingProgress":
    "جارٍ إرسال الملف على دفعات… {percent} %",
  "offline.savingAction": "جارٍ الحفظ {action} دون اتصال",
  "offline.saveAction": "حفظ {action} دون اتصال",
  "offline.saveFailedTitle":
    "تعذّر حفظ «{title}» {action} دون اتصال.",
  "offline.saveFailedGeneric":
    "تعذّر حفظ الملف {action} دون اتصال.",
  "offline.actionWatch": "للمشاهدة",
  "offline.actionListen": "للاستماع",

  // ── dates.* ───────────────────────────────────────────────────────────────
  "dates.today": "اليوم",
  "dates.yesterday": "أمس",
  "dates.noDate": "بدون تاريخ",

  // ── errors.* ──────────────────────────────────────────────────────────────
  "errors.appLoadTitle": "تعذّر تحميل التطبيق",
  "errors.appLoadBody":
    "حدث خطأ غير متوقع عند بدء Vidfetch. أعد تحميل الصفحة للمحاولة مرة أخرى.",
  "errors.unknown": "خطأ غير معروف",

  // ── status.* ──────────────────────────────────────────────────────────────
  "status.queued": "في قائمة الانتظار",
  "status.resolving": "جارٍ التحليل",
  "status.fetchingInformation": "جارٍ جلب المعلومات",
  "status.downloading": "جارٍ التحضير",
  "status.processing": "جارٍ المعالجة",
  "status.ready": "جاهز",
  "status.partial": "جزئي",
  "status.completed": "مكتمل",
  "status.failed": "فشل",
  "status.cancelled": "ملغى",
  "status.pending": "لم يُنزَّل",
  "status.downloaded": "تم التنزيل",
  "status.missing": "الملف غير موجود",
  "status.unknown": "حالة غير معروفة",

  // ── format.* ──────────────────────────────────────────────────────────────
  "format.min": "الحد الأدنى",
  "format.normal": "عادي · 720p",
  "format.max": "الحد الأقصى",
  "format.music": "موسيقى (MP3 320)",
  "format.qualityAria": "جودة التنزيل: {quality}",

  // ── info.* ────────────────────────────────────────────────────────────────
  "info.playlist": "قائمة تشغيل",
  "info.video": "فيديو",
  "info.videoCountOne": "{count} فيديو",
  "info.videoCountMany": "{count} فيديوهات",
  "info.songCountOne": "{count} أغنية",
  "info.songCountMany": "{count} أغانٍ",
  "info.format": "التنسيق",
  "info.embedSubs": "تضمين الترجمة إن كانت متاحة",
  "info.starting": "جارٍ البدء…",
  "info.downloadPlaylist": "تنزيل قائمة التشغيل",
  "info.download": "تنزيل",

  // ── job.* ─────────────────────────────────────────────────────────────────
  "job.untitled": "عنصر بلا عنوان",
  "job.playlistPrefix": "قائمة تشغيل · ",
  "job.playlistItemPrefix": "من القائمة · ",
  "job.videoOf": "الفيديو {index} من {total}",
  "job.songOf": "الأغنية {index} من {total}",
  "job.cancelAria": "إلغاء تحضير {title}",
  "job.cancel": "إلغاء",
  "job.cancelling": "جارٍ الإلغاء…",
  "job.preparing": "جارٍ تحضير الملف على الخادم…",
  "job.progressAria": "تقدم تحضير {title}",
  "job.itemProgressAria": "تقدم الفيديو {index}",
  "job.songProgressAria": "تقدم الأغنية {index}",
  "job.etaRemaining": "متبقٍ {eta}",
  "job.failed": "تعذّر تحضير الملف.",
  "job.cancelledHint": "أُلغي التنزيل. يمكنك إعادة المحاولة أو حذفه.",
  "job.retryAria": "أعد المحاولة: {title}",
  "job.retrying": "جارٍ إعادة المحاولة…",
  "job.deleteAria": "حذف: {title}",
  "job.deleting": "جارٍ الحذف…",
  "job.playlistTally": "{ready}/{total}",
  "job.playlistTallyAria": "{ready} من {total} عناصر جاهزة",
  "job.openPlaylist": "فتح قائمة التشغيل",
  "job.showItems": "إظهار العناصر",
  "job.hideItems": "إخفاء العناصر",
  "job.itemsLoading": "جارٍ تحميل العناصر…",
  "job.itemsFailed": "تعذّر تحميل عناصر القائمة.",
  "job.itemsEmpty": "لا تحتوي هذه القائمة على عناصر.",
  "job.retryItemAria": "أعد المحاولة: {title}",

  // ── progress.* ────────────────────────────────────────────────────────────
  "progress.label": "التقدم",
  "progress.inProgress": "قيد التنفيذ",

  // ── search.* ──────────────────────────────────────────────────────────────
  "search.submit": "بحث",
  "search.fieldLabel": "ابحث عن فيديو أو الصق رابطًا",
  "search.openLink": "فتح الرابط",
  "search.resultCount": "{count} نتيجة",
  "search.resultCountOne": "نتيجة واحدة",
  "search.empty": "لا نتائج لـ «{query}»",
  "search.emptyHint": "الصق الرابط إن كنت تعرفه.",
  "search.gaveUp":
    "تعذّر جلب الأغاني من YouTube. أعد المحاولة بعد قليل أو الصق الرابط.",
  "search.backToResults": "العودة إلى النتائج",
  "search.previewNote":
    "معاينة في مشغّل YouTube. تتوقف عند قفل الشاشة أو إغلاق التطبيق.",
  "search.previewBlocked": "هذا الفيديو لا يسمح بالمعاينة.",
  "search.openOnYouTube": "فتح في YouTube",
  "search.previewAria": "تشغيل معاينة {title}",
  "search.alreadyDownloading": "جارٍ التنزيل",
  "search.untitled": "بدون عنوان",
  "search.loading": "جارٍ البحث…",
  "search.retry": "أعد المحاولة",

  // ── url.* ─────────────────────────────────────────────────────────────────
  "url.required": "أدخل رابط فيديو أو قائمة تشغيل.",
  "url.invalid": "أدخل رابط http(s) صالحًا.",
  "url.label": "رابط الفيديو أو قائمة التشغيل",
  "url.placeholder": "الصق رابط فيديو أو قائمة تشغيل",
  "url.submit": "احصل على المعلومات",

  // ── transfers.* ───────────────────────────────────────────────────────────
  "transfers.queued": "في قائمة الانتظار",
  "transfers.sending": "جارٍ إرسال الملف على دفعات…",
  "transfers.completed": "اكتملت عملية النقل",
  "transfers.failedSend": "تعذّر إرسال الملف.",
  "transfers.cancelled": "أُلغيت عملية النقل.",
  "transfers.aborted": "أُلغيت عملية النقل.",
  "transfers.defaultTitle": "ملف",
  "transfers.prepareFailed": "تعذّر تحضير الملف للتنزيل.",
  "transfers.incomplete":
    "توقفت عملية النقل قبل الوصول إلى النهاية.",
  "transfers.empty": "الملف المستلم فارغ.",
  "transfers.bytesOf": "{received} من {total}",
  "transfers.summary": "الملفات {completed}/{total} · {percent} %",
  "transfers.panelTitle": "عمليات النقل إلى الجهاز",
  "transfers.panelProgress": "تقدم عمليات النقل",
  "transfers.destinationOffline": "للاستخدام دون اتصال",
  "transfers.destinationDevice": "ملف للجهاز",
  "transfers.cancelAria": "إلغاء عملية النقل",
  "transfers.retry": "استئناف",
  "transfers.retryAria": "استئناف عملية النقل",
  "transfers.dismiss": "تجاهل عملية النقل",
  "transfers.progressAria": "تقدم نقل «{title}»",
  "transfers.inlineQueued": "في انتظار إرسال الملف…",
  "transfers.inlineSending":
    "جارٍ إرسال الملف على دفعات… {bytes}",

  // ── downloads.* ───────────────────────────────────────────────────────────
  "downloads.loadFailed": "تعذّر تحميل التنزيلات.",

  // ── media.* ───────────────────────────────────────────────────────────────
  "media.openFailed": "تعذّر فتح ملف الوسائط.",

  // ── api.* ─────────────────────────────────────────────────────────────────
  "api.network": "لا يوجد اتصال بالخادم.",
  "api.offlineUnavailable":
    "يتطلب هذا الإجراء اتصالًا. أعد المحاولة عند استعادة الشبكة.",
  "api.requestFailed": "فشل الطلب ({status}).",
  "api.coverRead": "تعذّرت قراءة الصورة.",
  "api.coverTooLarge": "تتجاوز الصورة حد 5 ميبيبايت.",
  "api.coverTypeUnsupported":
    "التنسيق غير مدعوم. استخدم JPEG أو PNG أو WebP.",

  // ── userMenu.* ────────────────────────────────────────────────────────────
  "userMenu.account": "حساب {email}",
  "userMenu.roleAdmin": "الإدارة",
  "userMenu.roleUser": "مستخدم",
  "userMenu.switchAccount": "تبديل الحساب",

  // ── library.* ─────────────────────────────────────────────────────────────
  "library.songs": "الأغاني",
  "library.videos": "الفيديوهات",
  "library.albums": "الألبومات",
  "library.artists": "الفنانون",
  "library.songOne": "أغنية",
  "library.songMany": "أغانٍ",
  "library.videoOne": "فيديو",
  "library.videoMany": "فيديوهات",
  "library.loadingSongs": "جارٍ تحميل الأغاني…",
  "library.loadingVideos": "جارٍ تحميل الفيديوهات…",
  "library.loadFailedSongs": "تعذّر تحميل الأغاني.",
  "library.loadFailedVideos": "تعذّر تحميل الفيديوهات.",
  "library.emptyTitleSongs": "لا توجد أغانٍ بعد",
  "library.emptyTitleVideos": "لا توجد فيديوهات بعد",
  "library.emptyBodySongs": "ستظهر الأغاني التي تنزّلها هنا.",
  "library.emptyBodyVideos": "ستظهر الفيديوهات التي تنزّلها هنا.",
  "library.sortBy": "الترتيب حسب: {label}",
  "library.sortDownloaded": "تاريخ التنزيل",
  "library.sortTitle": "العنوان (أ–ي)",
  "library.searchEmptyTitle": "لا توجد نتائج للبحث",
  "library.searchEmptyBody":
    "لا توجد نتائج تطابق «{query}». جرّب مصطلحًا آخر أو امسح البحث.",
  "library.pageRange": "{from}–{to} من {total}",
  "library.removeTitle": "هل تريد إزالة هذا العنصر؟",
  "library.removeBodyPrefix": "سيتم إخفاء ",
  "library.removeBodySuffix":
    " من {items}. لا يُحذف الملف المشترك ويبقى التنزيل في السجل.",
  "library.removed": "أُزيل من المكتبة",
  "library.removeFailed": "تعذّر الحذف",
  "library.trackUpdated": "تم تحديث الأغنية",
  "library.sectionAria": "قسم المكتبة",
  "library.searchActiveAria": "البحث في المكتبة (نشط: «{query}»)",
  "library.searchAria": "البحث في المكتبة",
  "library.searchPlaceholder": "ابحث بالعنوان أو الفنان أو الألبوم",
  "library.closeSearch": "إغلاق البحث",

  // ── playlists.* ───────────────────────────────────────────────────────────
  "playlists.curated": "قوائمي",
  "playlists.create": "إنشاء قائمة",
  "playlists.loadingCurated": "جارٍ تحميل قوائمك…",
  "playlists.emptyTitle": "لا توجد قوائم بعد",
  "playlists.emptyBody":
    "أنشئ قائمة لتجميع الأغاني بالترتيب الذي تريده.",
  "playlists.shared": "تمت مشاركتها معي",
  "playlists.loadCuratedFailed": "تعذّر تحميل قوائمك.",
  "playlists.loadSharedFailed":
    "تعذّر تحميل القوائم المشتركة معك.",
  "playlists.created": "تم إنشاء «{name}»",
  "playlists.sharedBy": "شاركها {owner}",
  "playlists.otherUser": "مستخدم آخر",

  // ── playlistDialog.* ──────────────────────────────────────────────────────
  "playlistDialog.editTitle": "تعديل القائمة",
  "playlistDialog.createTitle": "إنشاء قائمة",
  "playlistDialog.editBody": "حدّث الاسم والوصف.",
  "playlistDialog.createBody":
    "أعطِ القائمة اسمًا. يمكنك إضافة أغانٍ بعد ذلك.",
  "playlistDialog.name": "الاسم",
  "playlistDialog.description": "الوصف (اختياري)",
  "playlistDialog.portrait": "الغلاف",
  "playlistDialog.choosePortrait": "اختر صورة",
  "playlistDialog.changePortrait": "تغيير الصورة",
  "playlistDialog.removePortrait": "إزالة الصورة",
  "playlistDialog.nameRequired": "يلزم اسم للقائمة.",
  "playlistDialog.descriptionTooLong":
    "لا يمكن أن يتجاوز الوصف {max} حرفًا.",
  "playlistDialog.saveFailed": "تعذّر حفظ قائمة التشغيل.",

  // ── groupEdit.* ───────────────────────────────────────────────────────────
  "groupEdit.albumTitle": "تعديل الألبوم",
  "groupEdit.groupTitle": "تعديل المجموعة",
  "groupEdit.applies": "سيُطبَّق على {count} {songs}.",
  "groupEdit.artistOptionalNote": "الفنان اختياري.",
  "groupEdit.albumRequired": "يلزم اسم للألبوم.",
  "groupEdit.artistRequired": "يلزم اسم للفنان.",
  "groupEdit.partialFailed":
    "تعذّر حفظ {failed} من {total} أغانٍ. أعد المحاولة.",
  "groupEdit.saveFailed": "تعذّر حفظ تغييرات المجموعة.",
  "groupEdit.album": "الألبوم",
  "groupEdit.artistOptional": "الفنان (اختياري)",
  "groupEdit.artist": "الفنان",

  // ── admin.* ───────────────────────────────────────────────────────────────
  "admin.title": "المستخدمون",
  "admin.subtitle":
    "وافق على وصول الحسابات أو ألغِه. تُطبَّق التغييرات فورًا على الخادم.",
  "admin.refresh": "تحديث",
  "admin.loading": "جارٍ تحميل المستخدمين…",
  "admin.emptyTitle": "لا يوجد مستخدمون بعد",
  "admin.emptyBody":
    "عندما ينشئ أحدهم حسابًا، سيظهر هنا للموافقة عليه.",
  "admin.summary": "{total} مستخدم · {pending} بانتظار الموافقة",
  "admin.approved": "موافق عليه",
  "admin.pending": "معلّق",
  "admin.admin": "مسؤول",
  "admin.user": "مستخدم",
  "admin.self": "أنت",
  "admin.approvedAt": "تمت الموافقة في {date}",
  "admin.createdAt": "أُنشئ في {date}",
  "admin.resetPassword": "إعادة تعيين كلمة المرور",
  "admin.resetSelfTitle": "استخدم الإعدادات لتغيير كلمة مرورك",
  "admin.revoke": "إلغاء الوصول",
  "admin.revokeSelfTitle": "لا يمكنك إلغاء وصول حسابك",
  "admin.approve": "موافقة",
  "admin.accessApproved": "تمت الموافقة على وصول {email}",
  "admin.accessRevoked": "تم إلغاء وصول {email}",
  "admin.loadFailed": "تعذّر تحميل القائمة.",
  "admin.updateFailed": "تعذّر تحديث المستخدم.",
  "admin.noEmail": "(بلا بريد)",
  "admin.passwordReset": "تمت إعادة تعيين كلمة المرور لـ {email}",

  // ── adminReset.* ──────────────────────────────────────────────────────────
  "adminReset.titleReset": "إعادة تعيين كلمة المرور",
  "adminReset.titleDone": "تمت إعادة تعيين كلمة المرور",
  "adminReset.descriptionReset":
    "أنت تعيد تعيين كلمة مرور {email}. يجب إنهاء جميع جلساته.",
  "adminReset.descriptionDone":
    "كلمة المرور المؤقتة لـ {email} تظهر مرة واحدة فقط.",
  "adminReset.temporaryPassword": "كلمة مرور مؤقتة",
  "adminReset.generate": "توليد",
  "adminReset.generateHelp": "أنشئ كلمة مرور مؤقتة قوية.",
  "adminReset.generateFailed":
    "هذا المتصفح لا يسمح بتوليد كلمة مرور آمنة. اكتب واحدة يدويًا.",
  "adminReset.fieldHint":
    "بين {min} و{max} حرفًا. كلمة المرور المولّدة من {generated} حرفًا.",
  "adminReset.minError":
    "يجب أن تتكون كلمة المرور من {min} أحرف على الأقل.",
  "adminReset.maxError":
    "لا يمكن أن تتجاوز كلمة المرور {max} حرفًا.",
  "adminReset.resetFailed": "تعذّرت إعادة تعيين كلمة المرور.",
  "adminReset.copy": "نسخ",
  "adminReset.copied": "تم النسخ",
  "adminReset.copyAria": "نسخ كلمة المرور",
  "adminReset.copyFailed":
    "تعذّر النسخ تلقائيًا. حدّد كلمة المرور وانسخها يدويًا.",
  "adminReset.warningOneTime":
    "لن تُعرض مرة أخرى. احفظها الآن في مكان آمن.",
  "adminReset.warningSessionsPrefix":
    "عند إعادة التعيين، سيتم إنهاء ",
  "adminReset.warningSessionsBold": "جميع الجلسات",
  "adminReset.warningSessionsSuffix":
    " لهذا الحساب. ستُعرض كلمة المرور مرة واحدة فقط.",
  "adminReset.resetting": "جارٍ إعادة التعيين…",
  "adminReset.resetAction": "إعادة تعيين كلمة المرور",

  // ── addToPlaylist.* ───────────────────────────────────────────────────────
  "addToPlaylist.title": "إضافة إلى قائمة",
  "addToPlaylist.untitled": "أغنية بلا عنوان",
  "addToPlaylist.loading": "جارٍ تحميل القوائم…",
  "addToPlaylist.listAria": "قوائمي",
  "addToPlaylist.empty":
    "ليست لديك قوائم تشغيل بعد. أنشئ واحدة أدناه.",
  "addToPlaylist.loadFailed": "تعذّر تحميل القوائم.",
  "addToPlaylist.addFailed": "تعذّرت إضافة الأغنية.",
  "addToPlaylist.alreadyThere":
    "«{track}» موجودة بالفعل في «{playlist}»",
  "addToPlaylist.added": "تمت إضافة «{track}» إلى «{playlist}»",
  "addToPlaylist.nameLabel": "اسم القائمة",
  "addToPlaylist.createAndAdd": "إنشاء وإضافة",
  "addToPlaylist.createFailed": "تعذّر إنشاء قائمة التشغيل.",
  "addToPlaylist.createAddFailed":
    "أُنشئت القائمة، لكن تعذّرت إضافة الأغنية.",
  "addToPlaylist.createAddFailedWith":
    "أُنشئت القائمة، لكن تعذّرت إضافة الأغنية: {message}",

  // ── share.* ───────────────────────────────────────────────────────────────
  "share.title": "مشاركة القائمة",
  "share.description":
    "يمكن للمدعوين الاستماع إلى الأغاني وتنزيلها، لكن لا يمكنهم تعديل القائمة.",
  "share.share": "مشاركة",
  "share.emailRequired": "أدخل البريد الإلكتروني للشخص.",
  "share.emailInvalid": "أدخل بريدًا إلكترونيًا صالحًا.",
  "share.loadFailed": "تعذّر تحميل قائمة المستلمين.",
  "share.sharedWith": "تمت مشاركة القائمة مع {email}",
  "share.failed": "تعذّرت مشاركة القائمة مع هذا البريد.",
  "share.accessRevoked": "تم سحب وصول {email}",
  "share.revokeFailed": "تعذّر سحب وصول هذا الشخص.",
  "share.recipients": "لديهم وصول",
  "share.loadingRecipients": "جارٍ تحميل المستلمين…",
  "share.noShares": "لم تشارك هذه القائمة مع أحد بعد.",
  "share.readOnly": "للقراءة فقط",
  "share.revokeAria": "سحب وصول {email}",

  // ── track.* ───────────────────────────────────────────────────────────────
  "track.editTitle": "تعديل التفاصيل",
  "track.untitled": "أغنية بلا عنوان",
  "track.cover": "الغلاف",
  "track.coverHint": "JPEG أو PNG أو WebP · بحد أقصى 5 ميبيبايت",
  "track.chooseImage": "اختيار صورة",
  "track.chooseCoverAria": "اختيار صورة الغلاف",
  "track.discardImage": "تجاهل الصورة",
  "track.restoreCover": "استعادة الغلاف",
  "track.removeCover": "إزالة الغلاف",
  "track.titleLabel": "العنوان",
  "track.artist": "الفنان",
  "track.album": "الألبوم",
  "track.formatUnsupported":
    "التنسيق غير مدعوم ({type}). استخدم JPEG أو PNG أو WebP.",
  "track.unknownFormat": "غير معروف",
  "track.saveFailed": "تعذّر حفظ تغييرات الأغنية.",

  // ── artists.* ─────────────────────────────────────────────────────────────
  "artists.unknownArtist": "فنان غير معروف",
  "artists.unknownAlbum": "ألبوم غير معروف",
  "artists.groupBy": "تجميع الموسيقى حسب",
  "artists.backToArtists": "العودة إلى الفنانين",
  "artists.backToAlbums": "العودة إلى الألبومات",
  "artists.editAlbum": "تعديل الألبوم",
  "artists.editGroup": "تعديل المجموعة",
  "artists.emptyTitle": "لا يوجد فنانون أو ألبومات بعد",
  "artists.emptyBody":
    "ستظهر الأغاني المنزّلة هنا، مجمّعة حسب الفنان والألبوم.",
  "artists.loading": "جارٍ تحميل الموسيقى…",
  "artists.loadFailed": "تعذّر تحميل الأغاني.",
  "artists.applied": "تم تطبيق التغييرات",

  // ── playlistAdd.* ─────────────────────────────────────────────────────────
  "playlistAdd.title": "إضافة أغانٍ",
  "playlistAdd.addFailed": "تعذّرت إضافة الأغنية إلى القائمة",
  "playlistAdd.removeFailed": "تعذّرت إزالة الأغنية من القائمة",
  "playlistAdd.loading": "جارٍ تحميل القائمة…",
  "playlistAdd.searchLabel": "بحث عن أغانٍ",
  "playlistAdd.filterAll": "الكل",
  "playlistAdd.filterImages": "الصور",
  "playlistAdd.notFoundTitle": "لم يتم العثور على قائمة التشغيل",
  "playlistAdd.emptyLibraryTitle": "لا توجد أغانٍ في المكتبة بعد",
  "playlistAdd.emptyLibraryBody":
    "نزّل فيديوهات أو صوتًا من الرئيسية وستظهر هنا لإضافتها إلى القائمة.",
  "playlistAdd.goHome": "الذهاب إلى الرئيسية",
  "playlistAdd.emptyFilterTitle": "لا يوجد شيء هنا",
  "playlistAdd.emptyFilterBody":
    "جرّب عامل تصفية آخر لعرض المزيد من أغاني المكتبة.",
  "playlistAdd.addAria": "إضافة إلى القائمة",
  "playlistAdd.removeAria": "إزالة من القائمة",

  // ── playlistDetail.* ──────────────────────────────────────────────────────
  "playlistDetail.loadFailed": "تعذّر تحميل قائمة التشغيل.",
  "playlistDetail.offlineTitle":
    "قائمة التشغيل هذه غير متاحة دون اتصال",
  "playlistDetail.notFoundTitle": "لم يتم العثور على قائمة التشغيل",
  "playlistDetail.offlineBody":
    "افتح هذه القائمة مرة واحدة مع الاتصال لحفظ بياناتها على الجهاز.",
  "playlistDetail.notFoundBody": "قائمة التشغيل هذه غير موجودة.",
  "playlistDetail.deleteAria": "حذف قائمة التشغيل",
  "playlistDetail.downloaded": "{ready} من {total} منزّلة",
  "playlistDetail.failedCount": " · {count} فاشلة",
  "playlistDetail.progress": "تقدم تحضير قائمة التشغيل",
  "playlistDetail.zipAria": "تنزيل قائمة التشغيل كملف ZIP",
  "playlistDetail.loading": "جارٍ تحميل قائمة التشغيل…",
  "playlistDetail.noItemsFailedTitle": "لا توجد عناصر منزّلة",
  "playlistDetail.noItemsTitle": "لا توجد عناصر للعرض",
  "playlistDetail.noItemsFailedBody":
    "تظهر التنزيلات التي لم تكتمل في الرئيسية ضمن «التنزيلات الفاشلة».",
  "playlistDetail.noItemsBody":
    "لا تحتوي قائمة التشغيل هذه على عناصر للتنزيل بعد.",
  "playlistDetail.failedSummaryOne":
    "تعذّر تنزيل {count} عنصر. راجع «التنزيلات الفاشلة» في الرئيسية.",
  "playlistDetail.failedSummaryMany":
    "تعذّر تنزيل {count} عناصر. راجع «التنزيلات الفاشلة» في الرئيسية.",
  "playlistDetail.confirmDeleteTitle": "هل تريد حذف قائمة التشغيل؟",
  "playlistDetail.confirmDeletePrefix": "سيتم حذف ",
  "playlistDetail.confirmDeleteSuffix":
    " وعناصرها. لا تُحذف ملفات الوسائط المشتركة وتبقى التنزيلات في السجل.",
  "playlistDetail.deleted": "تم حذف قائمة التشغيل",
  "playlistDetail.deleteFailed": "تعذّر حذف قائمة التشغيل",
  "playlistDetail.zipFailed": "تعذّر تنزيل ملف ZIP",
  "playlistDetail.retryDownload": "إعادة التنزيل",

  // ── userPlaylist.* ────────────────────────────────────────────────────────
  "userPlaylist.updated": "تم تحديث قائمة التشغيل",
  "userPlaylist.removedTrack": "أُزيلت الأغنية من القائمة",
  "userPlaylist.removeFailed": "تعذّرت إزالة الأغنية من القائمة",
  "userPlaylist.orderFailed": "تعذّر حفظ ترتيب القائمة",
  "userPlaylist.options": "خيارات القائمة",
  "userPlaylist.delete": "حذف القائمة",
"userPlaylist.removeFromMine": "إزالة من قوائمي",
"userPlaylist.confirmRemoveTitle": "هل تريد إزالة هذه القائمة؟",
"userPlaylist.confirmRemoveBody": "ستختفي من قوائمك فقط، بينما يحتفظ بها الآخرون.",
  "userPlaylist.emptyTitle": "هذه القائمة فارغة",
  "userPlaylist.emptyOwnerBody":
    "أضف أغانٍ من مكتبتك لبدء الاستماع إليها بالترتيب.",
  "userPlaylist.emptyOtherBody": "لم يضف المالك أي أغانٍ بعد.",
  "userPlaylist.confirmDeleteSuffix":
    "تبقى الأغاني في مكتبتك؛ لا تُحذف ملفات الوسائط المشتركة.",
  "userPlaylist.deleting": "جارٍ الحذف…",
  "userPlaylist.moveUp": "نقل لأعلى",
  "userPlaylist.moveDown": "نقل لأسفل",
  "userPlaylist.removeFromPlaylist": "إزالة من القائمة",

  // ── help.* ────────────────────────────────────────────────────────────────
  "help.title": "المساعدة",
  "help.intro":
    "ستجد هنا كيفية تثبيت Vidfetch كتطبيق ويب وكيفية تنزيل الموسيقى والفيديوهات لتكون في متناولك.",
  "help.sectionAria": "قسم المساعدة",
  "help.install": "التثبيت",
  "help.download": "كيفية التنزيل",
  "help.installWeb": "ثبّت Vidfetch كتطبيق ويب",
  "help.installIntro":
    "يُثبَّت Vidfetch من المتصفح. لا حاجة إلى متجر تطبيقات: بعد التثبيت يُفتح في نافذة خاصة ويستمر في العمل دون اتصال.",
  "help.chooseDevice": "اختر جهازك",
  "help.chooseDeviceHelp":
    "تختلف الخطوات حسب المتصفح ونظام التشغيل.",
  "help.deviceAria": "الجهاز لتثبيت Vidfetch",
  "help.platformAndroid": "Android",
  "help.platformIphone": "iPhone",
  "help.platformDesktop": "سطح المكتب",
  "help.tipsTitle": "قبل البدء",
  "help.tip1":
    "Android وسطح المكتب: يلزم متصفح Chromium حديث (Chrome أو Edge أو Brave).",
  "help.tip2":
    "iPhone وiPad: يلزم Safari؛ المتصفحات الأخرى لا تسمح بتثبيت التطبيق.",
  "help.tip3":
    "بعد التثبيت يُفتح في وضع مستقل، دون شريط المتصفح.",
  "help.tip4":
    "تظل المكتبة المحفوظة للاستخدام دون اتصال متاحة دون اتصال.",
  "help.androidHeading": "Android مع Chrome",
  "help.androidSummary":
    "يلزم متصفح Chromium مثل Chrome أو Edge أو Brave. قد تختلف القائمة قليلًا حسب المتصفح.",
  "help.androidStep1Title": "افتح Vidfetch في Chrome",
  "help.androidStep1Detail":
    "سجّل الدخول بالحساب الذي تريد استخدامه.",
  "help.androidStep2Title": "اضغط قائمة النقاط الثلاث",
  "help.androidStep2Detail":
    "توجد في الزاوية العلوية اليمنى من المتصفح.",
  "help.androidStep3Title":
    "اختر «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق»",
  "help.androidStep3Detail":
    "يعتمد النص الدقيق على إصدار المتصفح.",
  "help.androidStep4Title": "أكّد التثبيت",
  "help.androidStep4Detail":
    "ستظهر أيقونة Vidfetch على الشاشة الرئيسية.",
  "help.androidNote":
    "بعد التثبيت يُفتح التطبيق في نافذة خاصة وتظل الأغاني المحفوظة للاستخدام دون اتصال متاحة.",
  "help.iphoneHeading": "iPhone مع Safari",
  "help.iphoneSummary":
    "على iPhone، يعمل التثبيت مع Safari فقط؛ المتصفحات الأخرى لا توفر هذا الخيار.",
  "help.iphoneStep1Title": "افتح Vidfetch في Safari",
  "help.iphoneStep1Detail":
    "تأكد من أنك تستخدم الحساب الذي تريده.",
  "help.iphoneStep2Title": "اضغط زر المشاركة",
  "help.iphoneStep2Detail":
    "هو رمز المربع مع سهم إلى الأعلى، في الشريط السفلي.",
  "help.iphoneStep3Title": "اختر «إضافة إلى الشاشة الرئيسية»",
  "help.iphoneStep3Detail":
    "قد تحتاج إلى التمرير في قائمة الإجراءات.",
  "help.iphoneStep4Title": "أكّد بـ «إضافة»",
  "help.iphoneStep4Detail":
    "ستظهر أيقونة Vidfetch على الشاشة الرئيسية.",
  "help.iphoneNote":
    "بعد الإضافة يُفتح التطبيق في وضع مستقل، دون شريط المتصفح، وتظل الأغاني المحفوظة للاستخدام دون اتصال متاحة.",
  "help.desktopHeading": "سطح المكتب مع Chrome أو Edge",
  "help.desktopSummary":
    "يلزم متصفح Chromium يدعم تطبيقات الويب القابلة للتثبيت، مثل Chrome أو Edge.",
  "help.desktopStep1Title": "افتح Vidfetch في Chrome أو Edge",
  "help.desktopStep1Detail":
    "يعمل أيضًا في متصفحات Chromium الأخرى المحدّثة.",
  "help.desktopStep2Title":
    "استخدم أيقونة التثبيت في شريط العنوان",
  "help.desktopStep2Detail":
    "إذا لم ترها، فافتح قائمة المتصفح واختر «تثبيت Vidfetch».",
  "help.desktopStep3Title": "أكّد التثبيت",
  "help.desktopStep3Detail":
    "ستُنشأ نافذة خاصة وإدخال في قائمة تطبيقات الحاسوب.",
  "help.desktopNote":
    "تعمل النافذة المثبَّتة كتطبيق مستقل وتحتفظ بالوصول إلى المكتبة المحفوظة للاستخدام دون اتصال.",
  "help.downloadTitle": "كيفية التنزيل",
  "help.downloadIntro":
    "تبدأ التنزيلات دائمًا من الرئيسية. عند اكتمالها تُضاف الملفات تلقائيًا إلى المكتبة.",
  "help.downloadStep1Title": "افتح الرئيسية والصق الرابط",
  "help.downloadStep1Detail":
    "انسخ عنوان فيديو أو قائمة تشغيل من YouTube والصقه في حقل الرئيسية. اضغط زر الاستعلام لمعرفة ما يمكن تنزيله.",
  "help.downloadStep2Title": "اختر الجودة",
  "help.downloadStep2Detail":
    "في قائمة الجودة اختر «الحد الأدنى» (حتى 480p؛ وينخفض تلقائيًا إلى ارتفاعات أقل عند الحاجة)، أو «عادي» (حتى 720p، وينخفض أيضًا إلى ارتفاعات أقل عند الحاجة)، أو «الحد الأقصى» (أفضل جودة متاحة). تُفتح قائمة الجودة دائمًا على «موسيقى (MP3 320)» وهو الافتراضي؛ وللمصادر الصوتية فقط هو الخيار الوحيد؛ وإذا تعذّر على الخادم تحويل الصوت إلى MP3 فأرسل ملف الصوت الأصلي. وإذا تعذّر على الخادم تقديم جودة الفيديو المختارة فأخذ أفضل تدفق متاح تلقائيًا، لذا لا يمنع اختيار الجودة التنزيل أبدًا. وإذا كان الفيديو يدعم الترجمة وأردتها ففعّل «تضمين الترجمة إن كانت متاحة» قبل التنزيل.",
  "help.downloadStep3Title": "ابدأ التنزيل",
  "help.downloadStep3Detail":
    "يظهر تقدم كل عنصر في الرئيسية. يمكنك متابعة التنقل في بقية التطبيق أثناء استمرار التنزيل. عندما يصبح الملف على الخادم يُرسل إلى الجهاز على دفعات ويعرض التطبيق شريط تقدم مع سرعة النقل.",
  "help.libraryTitle": "أين يظهر كل شيء",
  "help.library1":
    "في المكتبة، تعرض الأغاني والفيديوهات الملفات المنزّلة.",
  "help.library2":
    "تجمّع الألبومات والفنانون الأغاني المنزّلة تلقائيًا، بما فيها أغاني قائمة تشغيل من YouTube.",
  "help.library3":
    "يبقى تقدم التنزيل وأخطاؤه في الرئيسية؛ ولا تظهر في المكتبة.",
  "help.failedNote":
    "العناصر التي تفشل أو الفيديوهات الخاصة لا تصل أبدًا إلى المكتبة. تظهر فقط في قسم «التنزيلات الفاشلة» في الرئيسية، حيث يمكنك إعادة المحاولة أو الإلغاء.",
  "help.offlineTitle": "الاستماع دون اتصال",
  "help.offlineStep1Title": "اضغط أيقونة السحابة",
  "help.offlineStep1Detail":
    "في كل أغنية أو فيديو في المكتبة، يحفظ زر السحابة نسخة على الجهاز.",
  "help.offlineStep2Title": "انتظر علامة التحقق",
  "help.offlineStep2Detail":
    "عندما تتحول السحابة إلى علامة خضراء، يمكن تشغيل الملف دون اتصال، حتى في وضع الطيران.",

  // ── player.* ──────────────────────────────────────────────────────────────
  "player.unknownArtist": "فنان غير معروف",
  "player.pickSong": "اختر أغنية لبدء الاستماع",
  "player.previous": "الأغنية السابقة",
  "player.next": "الأغنية التالية",
  "player.shuffle": "تفعيل الترتيب العشوائي أو إيقافه",
  "player.seek": "موضع التشغيل",
  "player.positionOf": "{position} من {duration}",
  "player.minimize": "تصغير المشغل",
  "player.expand": "فتح المشغل بملء الشاشة",
  "player.label": "المشغل",
  "player.nothingPlaying": "لا يتم تشغيل شيء",
  "player.volume": "مستوى الصوت",
  "player.close": "إغلاق المشغل",
  "nowPlaying.aria": "يُشغَّل الآن",
  "nowPlaying.playing": "قيد التشغيل",
  "video.label": "مشغل الفيديو",
  "video.previous": "الفيديو السابق",
  "video.next": "الفيديو التالي",
  "video.minimize": "تصغير",
  "video.maximize": "تكبير",
  "video.close": "إغلاق الفيديو",
  "video.updated": "تم تحديث التفاصيل",
} satisfies Record<MessageKey, string>;
