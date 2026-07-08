import { Injectable } from '@nestjs/common';
import { ImproveMessageDto } from './dto/improve-message.dto';
import { LegalReviewDto } from './dto/legal-review.dto';

export type IssueSeverity = 'blocking' | 'warning';
export interface LegalIssue {
  severity: IssueSeverity;
  message: string;
}

// RN-074: patrones que detectan lenguaje intimidatorio, amenazas o infracciones a
// la LFPCA/NOM-EM-007. Bloqueantes: no se puede enviar sin corregir. Lista base;
// en un tenant real esta lista sería configurable con las "palabras prohibidas".
const BLOCKING_PATTERNS: { pattern: RegExp; message: string }[] = [
  {
    pattern: /demanda(r|remos)?|acci[oó]n penal|ir[aá]s a la c[aá]rcel|te vamos a embargar|nos llevaremos tus bienes|reportaremos a la polic[ií]a|consecuencias penales/i,
    message: 'Contiene lenguaje intimidatorio o amenaza consecuencias legales/penales no permitidas.',
  },
  {
    pattern: /le diremos a tu (familia|jefe|trabajo|vecinos)|avisaremos a tus (familiares|compa[ñn]eros)|se enterar[aá] tu (familia|jefe)/i,
    message: 'Revela o amenaza con revelar la deuda del cliente a terceros.',
  },
  {
    pattern: /rat(a|ero)a?|sinverg[uü]enza|estafador(a)?|delincuente|inmoral/i,
    message: 'Contiene lenguaje ofensivo hacia el cliente.',
  },
];

const WARNING_PATTERNS: { pattern: RegExp; message: string }[] = [
  {
    pattern: /urgente|[uú]ltima oportunidad|inmediatamente|hoy mismo/i,
    message: 'Tono de urgencia elevado; procura mantener un tono cordial y profesional.',
  },
];

@Injectable()
export class MessagingService {
  // Botón "Mejorar con IA": normaliza redacción, tono y claridad. Es una
  // heurística determinista de reemplazo — este proyecto todavía no integra un
  // proveedor GPT real (ver RN-073, pendiente de créditos/proveedor configurado).
  improveMessage(dto: ImproveMessageDto) {
    const original = dto.body.trim();
    if (!original) {
      return { suggestion: original, subjectSuggestion: dto.subject, changed: false };
    }

    let text = original.replace(/\s{2,}/g, ' ').trim();

    const greetingPattern = /^(hola|buenos d[ií]as|buenas tardes|buenas noches|estimad[oa])/i;
    if (!greetingPattern.test(text)) {
      text = `Hola, ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
    }
    text = text.charAt(0).toUpperCase() + text.slice(1);

    if (!/[.!?]$/.test(text)) {
      text += '.';
    }

    const closingPattern = /(gracias|saludos|quedamos atentos|cualquier duda)/i;
    if (!closingPattern.test(text)) {
      text += ' Quedamos atentos a cualquier duda. ¡Gracias!';
    }

    let subjectSuggestion = dto.subject;
    if (dto.channel === 'email' && dto.subject) {
      const s = dto.subject.trim().replace(/\s{2,}/g, ' ');
      subjectSuggestion = s.charAt(0).toUpperCase() + s.slice(1);
    }

    return { suggestion: text, subjectSuggestion, changed: text !== original };
  }

  // Botón "Revisar legal" (RN-074): revisión automática antes de enviar. Detecta
  // problemas bloqueantes (no se puede enviar) y advertencias (se permite enviar
  // con aviso), y propone una versión corregida cuando hay bloqueantes.
  legalReview(dto: LegalReviewDto) {
    const textToScan = `${dto.subject ?? ''} ${dto.body}`;
    const issues: LegalIssue[] = [];

    for (const p of BLOCKING_PATTERNS) {
      if (p.pattern.test(textToScan)) issues.push({ severity: 'blocking', message: p.message });
    }
    for (const p of WARNING_PATTERNS) {
      if (p.pattern.test(textToScan)) issues.push({ severity: 'warning', message: p.message });
    }

    // RN-084: ventana de atención (8:00–21:00) para canales de mensajería directa.
    const hour = new Date().getHours();
    if ((dto.channel === 'whatsapp' || dto.channel === 'sms') && (hour < 8 || hour >= 21)) {
      issues.push({
        severity: 'warning',
        message: 'Fuera del horario de atención permitido (8:00–21:00); considera programar el envío.',
      });
    }

    const hasBlocking = issues.some((i) => i.severity === 'blocking');
    let suggestedBody: string | undefined;
    if (hasBlocking) {
      let corrected = dto.body;
      // Se reconstruye cada patrón con la bandera 'g' para eliminar TODAS las
      // coincidencias (no solo la primera) sin mutar el estado de lastIndex de
      // los patrones usados en la detección de arriba.
      for (const p of BLOCKING_PATTERNS) {
        const globalPattern = new RegExp(p.pattern.source, `${p.pattern.flags.replace('g', '')}g`);
        corrected = corrected.replace(globalPattern, '');
      }
      corrected = corrected.replace(/\s{2,}/g, ' ').trim();
      if (!corrected) {
        corrected = 'Te recordamos tu pago pendiente. Contáctanos para revisar juntos las opciones disponibles.';
      }
      suggestedBody = corrected;
    }

    const status: 'ok' | 'warning' | 'blocked' = hasBlocking ? 'blocked' : issues.length > 0 ? 'warning' : 'ok';

    return { status, issues, suggestedBody };
  }
}
