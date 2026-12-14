import "server-only";

import nodemailer from "nodemailer";
import {
  mailFooterText,
  mailFromHeader,
  mailReplyTo,
  mailShellHtml,
} from "@/lib/mailFrom";

/**
 * 「密碼已成功變更」通知（取代 WordPress 預設的「《HOVER》通知：密碼已變更」，
 * 那封會露出後台網址與管理員信箱；WP 端需搭配 hover-password-change-email.php 關閉預設信）。
 * 寄送失敗只記錄，不影響密碼變更結果。
 */
export async function sendPasswordChangedMail(input: {
  email: string;
  name?: string;
}): Promise<void> {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass || !input.email) {
    console.error("[password-changed-mail] SMTP 設定不完整或缺少收件者，略過寄送");
    return;
  }

  const name = String(input.name || "").trim() || "會員";
  const esc = (s: string) =>
    s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  const text = [
    `親愛的 ${name}，`,
    "",
    "您的 HOVER 會員帳號密碼已成功變更。",
    "若此次變更為您本人操作，無須進行其他處理。",
    "若非您本人操作，請立即聯繫 HOVER 官方客服，以確保您的帳號安全。",
    "",
    mailFooterText(),
  ].join("\n");

  const html = mailShellHtml(`
      <p style="margin:0 0 16px;font-size:15px;line-height:1.8;">親愛的 ${esc(name)}，</p>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.8;color:#333;">您的 HOVER 會員帳號密碼已成功變更。</p>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.8;color:#333;">若此次變更為您本人操作，無須進行其他處理。</p>
      <p style="margin:0;font-size:15px;line-height:1.8;color:#333;">若非您本人操作，請立即聯繫 HOVER 官方客服，以確保您的帳號安全。</p>
  `);

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    await transporter.sendMail({
      from: mailFromHeader(),
      replyTo: mailReplyTo(),
      to: input.email,
      subject: "HOVER｜密碼已成功變更",
      text,
      html,
    });
  } catch (error) {
    console.error("[password-changed-mail] 寄送失敗：", error);
  }
}

/** Woo customer → 信件稱呼（姓名，無則空字串） */
export function customerDisplayName(customer: any): string {
  const first = String(customer?.first_name || customer?.billing?.first_name || "").trim();
  const last = String(customer?.last_name || customer?.billing?.last_name || "").trim();
  return `${last}${first}`.trim();
}
