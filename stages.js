// The fixed words of this slice: stages, the canonical spelling of a stage, and the refusal texts. Do not change this file.
export const STAGES = [
    'ST_OPEN', 'ST_CHECK', 'ST_FLAG', 'ST_PAUSE', 'ST_VOID', 'ST_SOURCE', 'ST_QUEUE', 'ST_MOVE', 'ST_MAKE', 'ST_MADE',
    'ST_TEST', 'ST_STORE', 'ST_HUB', 'ST_BILL', 'ST_BILLED', 'ST_SENT', 'ST_HANDED', 'ST_PAPER', 'ST_DONE', 'ST_CONTRACT'
];

// Trimmed, upper case, spaces and hyphens read as '_'. null for a value that is not text or is blank.
export const canonStage = (v) => (typeof v === 'string' && v.trim()) ? v.trim().toUpperCase().replace(/[\s-]+/g, '_') : null;

// Refusal texts: each gives { error, errorAr }.
export const TEXT = {
    save: (from, to) => ({
        error: `Refused: your role may not change the stage from ${from} to ${to} with a plain save; use the action of that step. Nothing was changed.`,
        errorAr: `مرفوض: دورك لا يسمح بتغيير الحالة من ${from} إلى ${to} بالحفظ العادي؛ استخدم إجراء الخطوة المطلوبة. لم يتغير شيء.`
    }),
    create: (to) => ({
        error: `Refused: your role may not create a record in stage ${to}; a new record starts in ST_OPEN. Nothing was created.`,
        errorAr: `مرفوض: دورك لا يسمح بإنشاء سجل في الحالة ${to}؛ السجل الجديد يبدأ في ST_OPEN. لم يتم إنشاء شيء.`
    }),
    role: (action) => ({
        error: `Refused: your role may not do ${action}. Nothing was changed.`,
        errorAr: `مرفوض: دورك لا يسمح بالإجراء ${action}. لم يتغير شيء.`
    }),
    state: (action, from) => ({
        error: `Refused: ${action} is not possible in stage ${from}. Nothing was changed.`,
        errorAr: `مرفوض: الإجراء ${action} غير ممكن في الحالة ${from}. لم يتغير شيء.`
    })
};
