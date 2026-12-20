import { useState } from "react";
import { useLanguage } from "../contexts/LanguageContext";
import { FEEDBACK_EMAIL } from "../utils/feedbackEmail";
import { prepareFeedbackEmail } from "../utils/feedbackScrub";
import ReportBugLink from "./ReportBugLink";
import ResponsiveModal from "./common/ResponsiveModal";
import FeedbackEmailActions from "./common/FeedbackEmailActions";
import EmailPreview from "./common/EmailPreview";

const DEFAULT_SUBJECT = "Contact from Vet-Rate.org";

function buildContactBody({ name, message }) {
  const lines = [];
  if (name.trim()) lines.push(`Name: ${name.trim()}`, "");
  lines.push("Message:", message.trim());
  return lines.join("\n");
}

const ContactUs = ({ onClose, onReportBug }) => {
  const { t } = useLanguage();

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
  });

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  return (
    <ResponsiveModal
      isOpen
      onClose={onClose}
      title={`📧 ${t("contactUs", "title")}`}
      size="lg"
      labelledBy="contact-us-title"
      footer={
        <ContactUsFooter onClose={onClose} onReportBug={onReportBug} t={t} />
      }
    >
      <div>
        <section className="mb-6">
          <p className="text-gray-700 mb-4">{t("contactUs", "introText")}</p>
        </section>

        <ContactUsForm formData={formData} handleChange={handleChange} t={t} />

        <ContactUsOtherWays t={t} />
        <ContactUsFaq t={t} />
      </div>
    </ResponsiveModal>
  );
};

const ContactUsFooter = ({ onClose, onReportBug, t }) => (
  <div className="flex items-center justify-between gap-3">
    {onReportBug ? (
      <ReportBugLink
        onClick={onReportBug}
        variant="auto"
        moduleName="Contact Us"
      />
    ) : (
      <span />
    )}
    <button
      onClick={onClose}
      className="min-h-[44px] px-6 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors"
    >
      {t("common", "close")}
    </button>
  </div>
);

const ContactUsFormFields = ({ formData, handleChange, t }) => (
  <>
    <div>
      <label
        htmlFor="name"
        className="block text-sm font-semibold text-gray-700 mb-2"
      >
        {t("contactUs", "nameLabel")}
      </label>
      <input
        type="text"
        id="name"
        name="name"
        autoComplete="name"
        value={formData.name}
        onChange={handleChange}
        className="w-full min-h-[44px] px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        placeholder={t("contactUs", "namePlaceholder")}
      />
    </div>

    <div>
      <label
        htmlFor="email"
        className="block text-sm font-semibold text-gray-700 mb-2"
      >
        {t("contactUs", "emailLabel")}
      </label>
      <input
        type="email"
        id="email"
        name="email"
        autoComplete="email"
        value={formData.email}
        onChange={handleChange}
        className="w-full min-h-[44px] px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        placeholder={t("contactUs", "emailPlaceholder")}
      />
      <p className="text-xs text-gray-500 mt-1 italic">
        {t("featureRequest", "emailPrivacyNote")}
      </p>
    </div>

    <div>
      <label
        htmlFor="subject"
        className="block text-sm font-semibold text-gray-700 mb-2"
      >
        {t("contactUs", "subjectLabel")}
      </label>
      <input
        type="text"
        id="subject"
        name="subject"
        value={formData.subject}
        onChange={handleChange}
        className="w-full min-h-[44px] px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        placeholder={t("contactUs", "subjectPlaceholder")}
      />
    </div>

    <div>
      <label
        htmlFor="message"
        className="block text-sm font-semibold text-gray-700 mb-2"
      >
        {t("contactUs", "messageLabel")} *
      </label>
      <textarea
        id="message"
        name="message"
        required
        value={formData.message}
        onChange={handleChange}
        rows="6"
        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
        placeholder={t("contactUs", "messagePlaceholder")}
      ></textarea>
    </div>
  </>
);

const ContactUsForm = ({ formData, handleChange, t }) => {
  const ready = formData.message.trim() !== "";
  const mail = prepareFeedbackEmail({
    subject: formData.subject.trim() || DEFAULT_SUBJECT,
    body: buildContactBody(formData),
    replyEmail: formData.email,
  });
  return (
    <div className="space-y-4">
      <ContactUsFormFields
        formData={formData}
        handleChange={handleChange}
        t={t}
      />

      <div className="bg-blue-50 border-l-4 border-blue-500 p-4">
        <p className="text-sm text-blue-800">
          <strong>{t("contactUs", "noteLabel")}:</strong>{" "}
          {t("contactUs", "noteText")}{" "}
          <a href={`mailto:${FEEDBACK_EMAIL}`} className="underline">
            {FEEDBACK_EMAIL}
          </a>
        </p>
      </div>

      {ready && (
        <EmailPreview
          kind="message"
          subject={mail.subject}
          body={mail.body}
          bodyHeight="h-48"
        />
      )}

      <FeedbackEmailActions
        subject={mail.subject}
        body={mail.body}
        disabled={!ready}
        disabledHint={t("feedbackEmail", "hintContact")}
      />
    </div>
  );
};

const ContactUsOtherWays = ({ t }) => (
  <section className="mt-8 pt-6 border-t border-gray-200">
    <h3 className="text-lg font-bold text-gray-800 mb-3">
      {t("contactUs", "otherWaysTitle")}
    </h3>
    <ul className="space-y-2 text-gray-700">
      <li>
        <strong>{t("contactUs", "githubLabel")}:</strong>{" "}
        <a
          href="https://github.com/ajohnsonnow/vet-rate-org"
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-700 underline hover:no-underline"
        >
          github.com/ajohnsonnow/vet-rate-org
        </a>
      </li>
      <li>
        <strong>{t("contactUs", "reportIssueLabel")}:</strong>{" "}
        {t("contactUs", "reportIssueText")}{" "}
        <a
          href="https://github.com/ajohnsonnow/vet-rate-org/issues"
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-700 underline hover:no-underline"
        >
          {t("contactUs", "githubIssuesPage")}
        </a>
      </li>
    </ul>
  </section>
);

const ContactUsFaq = ({ t }) => (
  <section className="mt-6">
    <h3 className="text-lg font-bold text-gray-800 mb-3">
      {t("contactUs", "faqTitle")}
    </h3>
    <div className="space-y-3">
      <div>
        <p className="font-semibold text-gray-800">
          {t("contactUs", "faq1Question")}
        </p>
        <p className="text-gray-700 text-sm">{t("contactUs", "faq1Answer")}</p>
      </div>
      <div>
        <p className="font-semibold text-gray-800">
          {t("contactUs", "faq2Question")}
        </p>
        <p className="text-gray-700 text-sm">{t("contactUs", "faq2Answer")}</p>
      </div>
      <div>
        <p className="font-semibold text-gray-800">
          {t("contactUs", "faq3Question")}
        </p>
        <p className="text-gray-700 text-sm">{t("contactUs", "faq3Answer")}</p>
      </div>
    </div>
  </section>
);

export default ContactUs;
