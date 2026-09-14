import { SESv2Client, SendEmailCommand, type SendEmailCommandInput } from "@aws-sdk/client-sesv2";

export function createSesClient(): SESv2Client {
  return new SESv2Client({
    region: process.env.AWS_REGION || "us-east-1",
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
    },
  });
}

export async function sendEmail(options: {
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  replyTo?: string;
  subject: string;
  text?: string;
  html?: string;
}): Promise<string | null> {
  const ses = createSesClient();
  const input: SendEmailCommandInput = {
    FromEmailAddress: options.from,
    Destination: {
      ToAddresses: options.to,
      ...(options.cc?.length ? { CcAddresses: options.cc } : {}),
      ...(options.bcc?.length ? { BccAddresses: options.bcc } : {}),
    },
    ...(options.replyTo ? { ReplyToAddresses: [options.replyTo] } : {}),
    Content: {
      Simple: {
        Subject: { Data: options.subject },
        Body: {
          ...(options.text ? { Text: { Data: options.text } } : {}),
          ...(options.html ? { Html: { Data: options.html } } : {}),
        },
      },
    },
  };
  const result = await ses.send(new SendEmailCommand(input));
  return result.MessageId ?? null;
}

export async function sendRawEmail(options: {
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  replyTo?: string;
  raw: string;
}): Promise<string | null> {
  const ses = createSesClient();
  const input: SendEmailCommandInput = {
    FromEmailAddress: options.from,
    Destination: {
      ToAddresses: options.to,
      ...(options.cc?.length ? { CcAddresses: options.cc } : {}),
      ...(options.bcc?.length ? { BccAddresses: options.bcc } : {}),
    },
    ...(options.replyTo ? { ReplyToAddresses: [options.replyTo] } : {}),
    Content: {
      Raw: { Data: new TextEncoder().encode(options.raw) },
    },
  };
  const result = await ses.send(new SendEmailCommand(input));
  return result.MessageId ?? null;
}
