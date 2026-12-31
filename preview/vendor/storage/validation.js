function isPlainObject(val) {
    return typeof val === 'object' && val !== null && !Array.isArray(val);
}
function isNonEmptyString(val) {
    return typeof val === 'string' && val.trim().length > 0;
}
/**
 * Validates a single KnowledgeItem strictly without mutating or fabricating missing required fields.
 */
export function validateKnowledgeItem(it, indexLabel = 'tài liệu') {
    if (!isPlainObject(it)) {
        return {
            valid: false,
            error: `${indexLabel} không phải là một đối tượng JSON hợp lệ.`,
        };
    }
    if (!isNonEmptyString(it.id)) {
        return {
            valid: false,
            error: `${indexLabel} thiếu trường định danh hợp lệ (id).`,
        };
    }
    if (!isNonEmptyString(it.title)) {
        return {
            valid: false,
            error: `${indexLabel} (id: "${it.id}") thiếu tiêu đề hợp lệ (title).`,
        };
    }
    if (typeof it.domain !== 'string' || !it.domain.trim()) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" (id: "${it.id}") thiếu trường lĩnh vực hợp lệ (domain).`,
        };
    }
    if (typeof it.understandingStatus !== 'string' || !it.understandingStatus.trim()) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" (id: "${it.id}") thiếu trạng thái hiểu hợp lệ (understandingStatus).`,
        };
    }
    // Level 1 validation
    if (!isPlainObject(it.level1)) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" có trường 'level1' không hợp lệ (phải là đối tượng chứa mainThesis và singleTakeaway).`,
        };
    }
    if (typeof it.level1.mainThesis !== 'string' || typeof it.level1.singleTakeaway !== 'string') {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" thiếu các trường bắt buộc trong level1 (mainThesis, singleTakeaway phải là chuỗi văn bản).`,
        };
    }
    // Level 2 validation
    if (!isPlainObject(it.level2)) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" có trường 'level2' không hợp lệ (phải là đối tượng chứa coreSummary và keyPoints).`,
        };
    }
    if (typeof it.level2.coreSummary !== 'string' || !Array.isArray(it.level2.keyPoints)) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" thiếu các trường bắt buộc trong level2 (coreSummary phải là chuỗi và keyPoints phải là danh sách).`,
        };
    }
    for (let k = 0; k < it.level2.keyPoints.length; k++) {
        const kp = it.level2.keyPoints[k];
        if (!isPlainObject(kp) || typeof kp.title !== 'string') {
            return {
                valid: false,
                error: `Tài liệu "${it.title}" có luận điểm then chốt thứ ${k + 1} không hợp lệ (phải là đối tượng chứa tiêu đề dạng chuỗi).`,
            };
        }
    }
    if (it.level2.boundaryConditions !== undefined && !Array.isArray(it.level2.boundaryConditions)) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" có trường boundaryConditions không phải là mảng danh sách.`,
        };
    }
    if (it.level2.commonMisconceptions !== undefined && !Array.isArray(it.level2.commonMisconceptions)) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" có trường commonMisconceptions không phải là mảng danh sách.`,
        };
    }
    // Level 3 validation
    if (!isPlainObject(it.level3)) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" có trường 'level3' không hợp lệ (phải là đối tượng ReadingLevel3).`,
        };
    }
    if (typeof it.level3.argumentAnalysis !== 'string') {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" thiếu trường argumentAnalysis dạng chuỗi trong level3.`,
        };
    }
    if (it.level3.simpleExplanations !== undefined &&
        !Array.isArray(it.level3.simpleExplanations)) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" có trường simpleExplanations trong level3 không phải là mảng.`,
        };
    }
    if (it.level3.verificationQuestions !== undefined &&
        !Array.isArray(it.level3.verificationQuestions)) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" có trường verificationQuestions trong level3 không phải là mảng.`,
        };
    }
    if (it.level3.epistemicDistinctions !== undefined) {
        if (!isPlainObject(it.level3.epistemicDistinctions)) {
            return {
                valid: false,
                error: `Tài liệu "${it.title}" có trường epistemicDistinctions trong level3 không hợp lệ.`,
            };
        }
        const ed = it.level3.epistemicDistinctions;
        for (const key of ['facts', 'opinions', 'hypotheses', 'inferences']) {
            if (ed[key] !== undefined && !Array.isArray(ed[key])) {
                return {
                    valid: false,
                    error: `Tài liệu "${it.title}" có trường level3.epistemicDistinctions.${key} không phải là mảng.`,
                };
            }
        }
    }
    // ActionPlan & nested PracticeLog validation
    if (!isPlainObject(it.actionPlan)) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" có trường 'actionPlan' không hợp lệ (phải là đối tượng kế hoạch hành động).`,
        };
    }
    if (typeof it.actionPlan.corePerspective !== 'string' ||
        typeof it.actionPlan.concreteAction !== 'string' ||
        typeof it.actionPlan.microVersion !== 'string') {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" thiếu các trường bắt buộc trong actionPlan (corePerspective, concreteAction, microVersion phải là chuỗi văn bản).`,
        };
    }
    if (!Array.isArray(it.actionPlan.practiceLogs)) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" có trường practiceLogs trong actionPlan không phải là mảng danh sách.`,
        };
    }
    for (let p = 0; p < it.actionPlan.practiceLogs.length; p++) {
        const log = it.actionPlan.practiceLogs[p];
        if (!isPlainObject(log) ||
            !isNonEmptyString(log.id) ||
            typeof log.date !== 'string' ||
            typeof log.note !== 'string' ||
            typeof log.successLevel !== 'string') {
            return {
                valid: false,
                error: `Tài liệu "${it.title}" có nhật ký thực hành (practiceLogs[${p}]) không hợp lệ (thiếu id, date, note hoặc successLevel).`,
            };
        }
    }
    // Nested RecallCards validation
    if (!Array.isArray(it.recallCards)) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" có trường recallCards không phải là mảng danh sách.`,
        };
    }
    for (let r = 0; r < it.recallCards.length; r++) {
        const card = it.recallCards[r];
        if (!isPlainObject(card) ||
            !isNonEmptyString(card.id) ||
            !isNonEmptyString(card.itemId) ||
            typeof card.question !== 'string' ||
            typeof card.expectedAnswer !== 'string' ||
            typeof card.nextReviewDue !== 'string' ||
            typeof card.repetitionStage !== 'number' ||
            typeof card.easeFactor !== 'number' ||
            typeof card.consecutiveSuccess !== 'number') {
            return {
                valid: false,
                error: `Tài liệu "${it.title}" có thẻ ôn tập (recallCards[${r}]) thiếu trường bắt buộc hoặc sai kiểu dữ liệu.`,
            };
        }
    }
    if (it.tags !== undefined && !Array.isArray(it.tags)) {
        return {
            valid: false,
            error: `Tài liệu "${it.title}" có trường tags không phải là mảng.`,
        };
    }
    return { valid: true, item: it };
}
/**
 * Validates a single KnowledgeLink strictly without mutating or fabricating missing required fields.
 */
export function validateKnowledgeLink(lk, indexLabel = 'liên kết') {
    if (!isPlainObject(lk)) {
        return {
            valid: false,
            error: `${indexLabel} không phải là một đối tượng JSON hợp lệ.`,
        };
    }
    if (!isNonEmptyString(lk.id)) {
        return {
            valid: false,
            error: `${indexLabel} thiếu trường định danh hợp lệ (id).`,
        };
    }
    if (!isNonEmptyString(lk.sourceId) || !isNonEmptyString(lk.targetId)) {
        return {
            valid: false,
            error: `Liên kết (id: "${lk.id}") thiếu sourceId hoặc targetId hợp lệ.`,
        };
    }
    if (!isNonEmptyString(lk.relationshipType)) {
        return {
            valid: false,
            error: `Liên kết (id: "${lk.id}") thiếu relationshipType hợp lệ.`,
        };
    }
    if (typeof lk.commonality !== 'string') {
        return {
            valid: false,
            error: `Liên kết (id: "${lk.id}") thiếu trường commonality dạng chuỗi.`,
        };
    }
    return { valid: true, link: lk };
}
/**
 * Deeply validates a complete dataset of items and links (no silent fixes or defaults).
 */
export function validateKnowledgeDataset(rawItems, rawLinks, options = {}) {
    if (!Array.isArray(rawItems)) {
        return {
            valid: false,
            error: 'Dữ liệu thiếu mảng danh sách "items" hợp lệ.',
            itemCount: 0,
            linkCount: 0,
        };
    }
    if (rawLinks !== undefined && !Array.isArray(rawLinks)) {
        return {
            valid: false,
            error: 'Trường "links" không phải là mảng danh sách hợp lệ.',
            itemCount: 0,
            linkCount: 0,
        };
    }
    const seenItemIds = new Set();
    const validatedItems = [];
    for (let i = 0; i < rawItems.length; i++) {
        const check = validateKnowledgeItem(rawItems[i], `Tài liệu thứ ${i + 1}`);
        if (check.valid === false) {
            return { valid: false, error: check.error, itemCount: 0, linkCount: 0 };
        }
        if (seenItemIds.has(check.item.id)) {
            return {
                valid: false,
                error: `Phát hiện trùng lặp ID tài liệu "${check.item.id}" (mục thứ ${i + 1}).`,
                itemCount: 0,
                linkCount: 0,
            };
        }
        seenItemIds.add(check.item.id);
        validatedItems.push(check.item);
    }
    const linksInput = Array.isArray(rawLinks) ? rawLinks : [];
    const seenLinkIds = new Set();
    const validatedLinks = [];
    const orphanLinkIds = [];
    for (let j = 0; j < linksInput.length; j++) {
        const linkCheck = validateKnowledgeLink(linksInput[j], `Liên kết thứ ${j + 1}`);
        if (linkCheck.valid === false) {
            return { valid: false, error: linkCheck.error, itemCount: 0, linkCount: 0 };
        }
        if (seenLinkIds.has(linkCheck.link.id)) {
            return {
                valid: false,
                error: `Phát hiện trùng lặp ID liên kết "${linkCheck.link.id}" (liên kết thứ ${j + 1}).`,
                itemCount: 0,
                linkCount: 0,
            };
        }
        seenLinkIds.add(linkCheck.link.id);
        const hasSource = seenItemIds.has(linkCheck.link.sourceId);
        const hasTarget = seenItemIds.has(linkCheck.link.targetId);
        if (!hasSource || !hasTarget) {
            orphanLinkIds.push(linkCheck.link.id);
            if (options.allowOrphanLinks === false) {
                return {
                    valid: false,
                    error: `Liên kết "${linkCheck.link.id}" tham chiếu tới tài liệu không tồn tại (${linkCheck.link.sourceId} -> ${linkCheck.link.targetId}).`,
                    itemCount: 0,
                    linkCount: 0,
                };
            }
        }
        validatedLinks.push(linkCheck.link);
    }
    return {
        valid: true,
        itemCount: validatedItems.length,
        linkCount: validatedLinks.length,
        orphanLinkIds: orphanLinkIds.length > 0 ? orphanLinkIds : undefined,
        data: {
            items: validatedItems,
            links: validatedLinks,
        },
    };
}
/**
 * Validates JSON backup string (compatible with Backup JSON v1.0).
 */
export function validateKnowledgeBackupStrict(jsonString, options = { allowOrphanLinks: true }) {
    try {
        const data = JSON.parse(jsonString);
        if (!isPlainObject(data)) {
            return {
                valid: false,
                error: 'Tệp không phải là cấu trúc JSON hợp lệ.',
                itemCount: 0,
                linkCount: 0,
            };
        }
        if (data.version !== undefined && String(data.version) !== '1.0') {
            return {
                valid: false,
                error: `Phiên bản tệp sao lưu không được hỗ trợ ("${String(data.version)}"). Hiện chỉ hỗ trợ phiên bản 1.0.`,
                itemCount: 0,
                linkCount: 0,
            };
        }
        return validateKnowledgeDataset(data.items, data.links, options);
    }
    catch (err) {
        return {
            valid: false,
            error: `Lỗi đọc cú pháp tệp JSON: ${err.message}`,
            itemCount: 0,
            linkCount: 0,
        };
    }
}
