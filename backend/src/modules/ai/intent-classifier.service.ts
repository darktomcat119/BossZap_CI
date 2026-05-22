import { Injectable, Logger } from '@nestjs/common';
import { GptService } from './gpt.service';

export type Intent =
  | 'SCHEDULE_CREATE'
  | 'SCHEDULE_QUERY'
  | 'SCHEDULE_UPDATE'
  | 'SCHEDULE_CANCEL'
  | 'FINANCE_INCOME'
  | 'FINANCE_EXPENSE'
  | 'FINANCE_QUERY'
  | 'REPORT_QUERY'
  | 'BUDGET_CREATE'
  | 'BUDGET_QUERY'
  | 'PRODUCT_QUERY'
  | 'CLIENT_QUERY'
  | 'CLIENT_PHOTO_SET'
  | 'SERVICE_ORDER_CREATE'
  | 'PROFILE_UPDATE'
  | 'PROFILE_QUERY'
  | 'LOGO_UPLOAD_REQUEST'
  | 'LANGUAGE_CHANGE'
  | 'GENERAL_QUERY'
  | 'ONBOARDING'
  | 'UNKNOWN';

export interface ClassifiedIntent {
  intent: Intent;
  confidence: number;
  extractedData: Record<string, unknown>;
  responseText: string;
}

const CLASSIFICATION_PROMPT = `You are an intent classifier for BossZap, a business management AI assistant.

Classify the user's message into ONE of these intents:
- SCHEDULE_CREATE: Creating a new appointment/event
- SCHEDULE_QUERY: Asking about existing appointments
- SCHEDULE_UPDATE: Changing an existing appointment
- SCHEDULE_CANCEL: Cancelling an appointment
- FINANCE_INCOME: Registering money received
- FINANCE_EXPENSE: Registering money spent
- FINANCE_QUERY: Asking about specific financial records ("quanto o João me deve", "despesas com tinta", "vendas do dia 10")
- REPORT_QUERY: Asking for an OVERVIEW / SUMMARY / REPORT covering the whole business — keywords: "relatório", "resumo do mês", "como foi o mês", "como tá o negócio", "manda o relatório", "report", "summary", "balance", "balanço". Extract optional "period" hint: "este mês" (default) | "mês passado" | "este ano" | "últimos 7 dias" | "últimos 30 dias". When the user says "manda o relatório" with no period, default to this month.
- BUDGET_CREATE: Creating a new quote/budget
- BUDGET_QUERY: Asking about existing quotes
- PRODUCT_QUERY: Asking about a product/service price in the catalog ("quanto custa X?")
- CLIENT_QUERY: Asking about a client ("dados da Maria", "quanto a Maria me deve")
- CLIENT_PHOTO_SET: Setting or updating a client's profile photo / avatar. Phrasings include "foto da Maria", "atualiza a foto do João", "essa é a foto do cliente Carlos", "muda a foto da Ana", "photo of client X", "set client X picture". Extract client_name from the utterance. This intent fires both when the user attached an image AND when they only said the words (the system handles the two-turn flow either way).
- SERVICE_ORDER_CREATE: Creating a service order
- PROFILE_UPDATE: Updating business profile info
- LANGUAGE_CHANGE: Changing preferred language
- GENERAL_QUERY: General questions about the system

Extract structured data when possible (dates, amounts, names, descriptions).

Respond in JSON format:
{
  "intent": "INTENT_NAME",
  "confidence": 0.0-1.0,
  "extracted_data": { ... },
  "needs_clarification": false,
  "clarification_question": ""
}`;

@Injectable()
export class IntentClassifierService {
  private readonly logger = new Logger(IntentClassifierService.name);

  constructor(private readonly gpt: GptService) {}

  async classify(
    text: string,
    language: string,
    context: Array<{ role: string; content: string }>,
  ): Promise<ClassifiedIntent> {
    try {
      const messages = [
        { role: 'system' as const, content: CLASSIFICATION_PROMPT },
        ...context.slice(-5).map((m) => ({
          role: m.role as 'user' | 'assistant',
          content: m.content,
        })),
        { role: 'user' as const, content: text },
      ];

      const response = await this.gpt.chat(messages);

      const parsed = this.parseClassification(response.content);
      this.logger.log(
        `Classified: ${parsed.intent} ` + `(${parsed.confidence})`,
      );
      return parsed;
    } catch (error) {
      this.logger.error(
        'Classification failed',
        error instanceof Error ? error.stack : String(error),
      );
      return {
        intent: 'UNKNOWN',
        confidence: 0,
        extractedData: {},
        responseText: '',
      };
    }
  }

  private parseClassification(raw: string): ClassifiedIntent {
    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        return {
          intent: 'UNKNOWN',
          confidence: 0,
          extractedData: {},
          responseText: '',
        };
      }

      const parsed = JSON.parse(jsonMatch[0]) as {
        intent: string;
        confidence: number;
        extracted_data?: Record<string, unknown>;
        needs_clarification?: boolean;
        clarification_question?: string;
      };

      return {
        intent: (parsed.intent || 'UNKNOWN') as Intent,
        confidence: parsed.confidence || 0,
        extractedData: parsed.extracted_data || {},
        responseText: parsed.needs_clarification
          ? parsed.clarification_question || ''
          : '',
      };
    } catch {
      return {
        intent: 'UNKNOWN',
        confidence: 0,
        extractedData: {},
        responseText: '',
      };
    }
  }
}
