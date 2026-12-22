import nodemailer from "nodemailer";
export const mailReady = () => !!process.env.SMTP_URL;
export const sendMail = (to: string, subject: string, text: string) => nodemailer.createTransport(process.env.SMTP_URL!).sendMail({ from: process.env.MAIL_FROM || "Standby <standby@localhost>", to, subject, text });
