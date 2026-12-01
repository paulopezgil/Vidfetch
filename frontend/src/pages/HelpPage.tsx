import { useState } from "react";
import Card from "../components/Card";
import Icon from "../components/Icon";
import SegmentedButton from "../components/SegmentedButton";
import { useI18n, type MessageKey } from "../i18n";

type Platform = "android" | "iphone" | "desktop";
type HelpSection = "install" | "download";
type Translate = (key: MessageKey) => string;

interface GuideStep {
  title: string;
  detail: string;
}

interface PlatformGuide {
  icon: string;
  heading: string;
  summary: string;
  steps: GuideStep[];
  note: string;
}

const SECTION_OPTIONS: ReadonlyArray<{
  value: HelpSection;
  labelKey: MessageKey;
  icon: string;
}> = [
  { value: "install", labelKey: "help.install", icon: "add_to_home_screen" },
  { value: "download", labelKey: "help.download", icon: "download" },
];

const PLATFORM_OPTIONS: ReadonlyArray<{
  value: Platform;
  labelKey: MessageKey;
  icon: string;
}> = [
  { value: "android", labelKey: "help.platformAndroid", icon: "android" },
  { value: "iphone", labelKey: "help.platformIphone", icon: "phone_iphone" },
  { value: "desktop", labelKey: "help.platformDesktop", icon: "computer" },
];

function buildGuides(t: Translate): Record<Platform, PlatformGuide> {
  return {
    android: {
      icon: "android",
      heading: t("help.androidHeading"),
      summary: t("help.androidSummary"),
      steps: [
        {
          title: t("help.androidStep1Title"),
          detail: t("help.androidStep1Detail"),
        },
        {
          title: t("help.androidStep2Title"),
          detail: t("help.androidStep2Detail"),
        },
        {
          title: t("help.androidStep3Title"),
          detail: t("help.androidStep3Detail"),
        },
        {
          title: t("help.androidStep4Title"),
          detail: t("help.androidStep4Detail"),
        },
      ],
      note: t("help.androidNote"),
    },
    iphone: {
      icon: "phone_iphone",
      heading: t("help.iphoneHeading"),
      summary: t("help.iphoneSummary"),
      steps: [
        {
          title: t("help.iphoneStep1Title"),
          detail: t("help.iphoneStep1Detail"),
        },
        {
          title: t("help.iphoneStep2Title"),
          detail: t("help.iphoneStep2Detail"),
        },
        {
          title: t("help.iphoneStep3Title"),
          detail: t("help.iphoneStep3Detail"),
        },
        {
          title: t("help.iphoneStep4Title"),
          detail: t("help.iphoneStep4Detail"),
        },
      ],
      note: t("help.iphoneNote"),
    },
    desktop: {
      icon: "computer",
      heading: t("help.desktopHeading"),
      summary: t("help.desktopSummary"),
      steps: [
        {
          title: t("help.desktopStep1Title"),
          detail: t("help.desktopStep1Detail"),
        },
        {
          title: t("help.desktopStep2Title"),
          detail: t("help.desktopStep2Detail"),
        },
        {
          title: t("help.desktopStep3Title"),
          detail: t("help.desktopStep3Detail"),
        },
      ],
      note: t("help.desktopNote"),
    },
  };
}

function buildPlatformTips(t: Translate): string[] {
  return [
    t("help.tip1"),
    t("help.tip2"),
    t("help.tip3"),
    t("help.tip4"),
  ];
}

function buildDownloadSteps(t: Translate): GuideStep[] {
  return [
    {
      title: t("help.downloadStep1Title"),
      detail: t("help.downloadStep1Detail"),
    },
    {
      title: t("help.downloadStep2Title"),
      detail: t("help.downloadStep2Detail"),
    },
    {
      title: t("help.downloadStep3Title"),
      detail: t("help.downloadStep3Detail"),
    },
  ];
}

function buildLibraryResults(t: Translate): string[] {
  return [
    t("help.library1"),
    t("help.library2"),
    t("help.library3"),
  ];
}

/**
 * Ajuda: installation and download guidance.
 *
 * Vidfetch is installed from the browser rather than an app store, and every
 * platform uses a different menu, so the install steps live behind their own
 * platform switch. A separate section explains how downloads and the library
 * fit together.
 */
export default function HelpPage() {
  const { t } = useI18n();
  const [section, setSection] = useState<HelpSection>("install");
  const [platform, setPlatform] = useState<Platform>("android");
  const guides = buildGuides(t);
  const platformTips = buildPlatformTips(t);
  const downloadSteps = buildDownloadSteps(t);
  const libraryResults = buildLibraryResults(t);
  const guide = guides[platform];

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h2 className="text-headline-small text-on-surface">{t("help.title")}</h2>
        <p className="mt-2 text-body-medium text-on-surface-variant">
          {t("help.intro")}
        </p>
      </div>

      <SegmentedButton
        label={t("help.sectionAria")}
        value={section}
        onChange={(value) => setSection(value as HelpSection)}
        options={SECTION_OPTIONS.map((option) => ({
          value: option.value,
          label: t(option.labelKey),
          icon: option.icon,
        }))}
      />

      {section === "install" ? (
        <>
          <section
            aria-labelledby="install-guide-heading"
            className="space-y-4"
          >
            <div>
              <h3
                id="install-guide-heading"
                className="text-title-large text-on-surface"
              >
                {t("help.installWeb")}
              </h3>
              <p className="mt-1 text-body-medium text-on-surface-variant">
                {t("help.installIntro")}
              </p>
            </div>

            <Card variant="outlined" className="space-y-4 p-4 sm:p-5">
              <div>
                <p className="text-title-medium text-on-surface">
                  {t("help.chooseDevice")}
                </p>
                <p className="mt-0.5 text-body-small text-on-surface-variant">
                  {t("help.chooseDeviceHelp")}
                </p>
              </div>
              <SegmentedButton
                label={t("help.deviceAria")}
                value={platform}
                onChange={(value) => setPlatform(value as Platform)}
                options={PLATFORM_OPTIONS.map((option) => ({
                  value: option.value,
                  label: t(option.labelKey),
                  icon: option.icon,
                }))}
              />
            </Card>
          </section>

          <section
            aria-labelledby="install-platform-heading"
            className="space-y-3"
          >
            <div className="flex items-center gap-2 px-1">
              <Icon
                name={guide.icon}
                className="text-[22px] text-on-surface-variant"
              />
              <h3
                id="install-platform-heading"
                className="text-title-medium text-on-surface"
              >
                {guide.heading}
              </h3>
            </div>

            <Card variant="outlined" className="p-4 sm:p-5">
              <p className="text-body-medium text-on-surface-variant">
                {guide.summary}
              </p>

              <ol className="mt-5 space-y-4">
                {guide.steps.map((step, index) => (
                  <li key={step.title} className="flex gap-3">
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-container text-label-large tabular-nums text-on-primary-container"
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-body-large text-on-surface">
                        {step.title}
                      </p>
                      <p className="mt-0.5 text-body-small text-on-surface-variant">
                        {step.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="mt-5 flex items-start gap-3 rounded-md bg-surface-container-high p-3">
                <Icon
                  name="info"
                  className="shrink-0 text-[20px] text-on-surface-variant"
                />
                <p className="text-body-small text-on-surface-variant">
                  {guide.note}
                </p>
              </div>
            </Card>
          </section>

          <section aria-labelledby="install-tips-heading" className="space-y-3">
            <h3
              id="install-tips-heading"
              className="px-1 text-title-medium text-on-surface"
            >
              {t("help.tipsTitle")}
            </h3>
            <Card variant="filled" className="p-4 sm:p-5">
              <ul className="space-y-3">
                {platformTips.map((tip) => (
                  <li key={tip} className="flex items-start gap-3">
                    <Icon
                      name="check_circle"
                      className="shrink-0 text-[20px] text-on-surface-variant"
                    />
                    <p className="min-w-0 text-body-medium text-on-surface-variant">
                      {tip}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        </>
      ) : (
        <>
          <section
            aria-labelledby="download-guide-heading"
            className="space-y-4"
          >
            <div>
              <h3
                id="download-guide-heading"
                className="text-title-large text-on-surface"
              >
                {t("help.downloadTitle")}
              </h3>
              <p className="mt-1 text-body-medium text-on-surface-variant">
                {t("help.downloadIntro")}
              </p>
            </div>

            <Card variant="outlined" className="p-4 sm:p-5">
              <ol className="space-y-4">
                {downloadSteps.map((step, index) => (
                  <li key={step.title} className="flex gap-3">
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-container text-label-large tabular-nums text-on-primary-container"
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-body-large text-on-surface">
                        {step.title}
                      </p>
                      <p className="mt-0.5 text-body-small text-on-surface-variant">
                        {step.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          </section>

          <section
            aria-labelledby="download-library-heading"
            className="space-y-3"
          >
            <h3
              id="download-library-heading"
              className="px-1 text-title-medium text-on-surface"
            >
              {t("help.libraryTitle")}
            </h3>
            <Card variant="outlined" className="p-4 sm:p-5">
              <ul className="space-y-3">
                {libraryResults.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <Icon
                      name="video_library"
                      className="shrink-0 text-[20px] text-on-surface-variant"
                    />
                    <p className="min-w-0 text-body-medium text-on-surface-variant">
                      {item}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
            <Card variant="filled" className="p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <Icon
                  name="error"
                  className="shrink-0 text-[20px] text-on-surface-variant"
                />
                <p className="min-w-0 text-body-medium text-on-surface-variant">
                  {t("help.failedNote")}
                </p>
              </div>
            </Card>
          </section>

          <section
            aria-labelledby="download-offline-heading"
            className="space-y-3"
          >
            <h3
              id="download-offline-heading"
              className="px-1 text-title-medium text-on-surface"
            >
              {t("help.offlineTitle")}
            </h3>
            <Card variant="outlined" className="p-4 sm:p-5">
              <ol className="space-y-4">
                <li className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container"
                  >
                    <Icon name="cloud_download" className="text-[18px]" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-body-large text-on-surface">
                      {t("help.offlineStep1Title")}
                    </p>
                    <p className="mt-0.5 text-body-small text-on-surface-variant">
                      {t("help.offlineStep1Detail")}
                    </p>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container"
                  >
                    <Icon name="check_circle" filled className="text-[18px]" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-body-large text-on-surface">
                      {t("help.offlineStep2Title")}
                    </p>
                    <p className="mt-0.5 text-body-small text-on-surface-variant">
                      {t("help.offlineStep2Detail")}
                    </p>
                  </div>
                </li>
              </ol>
            </Card>
          </section>
        </>
      )}
    </div>
  );
}
