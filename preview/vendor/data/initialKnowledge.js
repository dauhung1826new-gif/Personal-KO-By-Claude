const today = new Date().toISOString().split('T')[0];
export const INITIAL_KNOWLEDGE_ITEMS = [
    {
        id: 'k-sys-01',
        title: 'Tư duy Hệ thống & Độ trễ Phản hồi (Systems Thinking & Feedback Delays)',
        author: 'Donella Meadows (Thinking in Systems) & Peter Senge',
        sourceType: 'note',
        dateAdded: today,
        domain: 'Tư duy hệ thống & Trí tuệ',
        purpose: 'Đổi mới tư duy',
        complexity: 'Trung bình',
        estimatedReadingTimeMinutes: 5,
        provenanceQuotes: [
            {
                text: 'Một hệ thống là một tập hợp các yếu tố liên kết với nhau theo cách tạo ra kiểu hành vi riêng theo thời gian. Sự chậm trễ trong các vòng phản hồi là nguyên nhân phổ biến của sự dao động mất kiểm soát.',
                location: 'Chương 2: Cấu trúc Hệ thống',
                context: 'Giải thích vì sao can thiệp cục bộ thường phản tác dụng'
            }
        ],
        level1: {
            mainThesis: 'Nguyên nhân và kết quả trong các hệ thống phức tạp hiếm khi xuất hiện cùng một nơi hoặc cùng một lúc; sự chậm trễ trong phản hồi khiến con người phản ứng thái quá.',
            whyItMatters: 'Giải thích tại sao chúng ta thường thất bại khi cố gắng "sửa nhanh" các vấn đề trong công việc, sức khỏe hoặc quan hệ mà không thấy hiệu quả ngay.',
            shouldReadDeepOrSkip: 'Đáng đọc sâu',
            recommendationReason: 'Nền tảng của tư duy bậc hai (second-order thinking), giúp tránh các quyết định nóng vội.',
            singleTakeaway: 'Khi tác động vào một hệ thống phức tạp, hãy kiên nhẫn chờ đợi độ trễ phản hồi trước khi kết luận phương pháp vô hiệu.'
        },
        level2: {
            coreSummary: 'Tư duy hệ thống chuyển dịch tiêu điểm từ "sự kiện bề mặt" sang "cấu trúc và mô hình vận hành tiềm ẩn". Điểm mù lớn nhất của nhận thức con người là kỳ vọng mối quan hệ tuyến tính: làm A là có ngay B. Trên thực tế, các hệ thống tự nhiên và xã hội luôn có vòng lặp phản hồi âm (cân bằng) hoặc dương (khuếch đại) kèm theo một khoảng trễ thời gian (delay).',
            keyPoints: [
                {
                    title: 'Vòng lặp phản hồi thay vì đường thẳng',
                    explanation: 'Hành động của bạn làm thay đổi trạng thái hệ thống, và trạng thái mới lại tác động ngược lại chính bạn.',
                    reasoning: 'Mọi can thiệp đều tạo ra hiệu ứng lan tỏa, không có gì tồn tại cô lập.'
                },
                {
                    title: 'Độ trễ phản hồi (Feedback Delay) gây phản ứng quá đà',
                    explanation: 'Giống như việc chỉnh vòi nước nóng: vặn hết cỡ vì chưa thấy nóng ngay, 30 giây sau nước sôi bỏng tay.',
                    reasoning: 'Nhận thức con người bị đánh lừa bởi cảm giác "chưa có gì xảy ra" trong giai đoạn trễ.'
                },
                {
                    title: 'Điểm đòn bẩy (Leverage Points)',
                    explanation: 'Thay vì dùng nhiều lực vào triệu chứng bề mặt, hãy tìm nơi tác động nhỏ nhưng tạo chuyển biến cấu trúc lớn.',
                    reasoning: 'Cấu trúc hệ thống quyết định hành vi, thay đổi cấu trúc hiệu quả hơn thay đổi con người.'
                }
            ],
            conceptsAndPrinciples: [
                {
                    term: 'Vòng phản hồi cân bằng (Balancing Loop)',
                    definition: 'Cơ chế tự điều chỉnh nhằm đưa hệ thống về trạng thái mục tiêu hoặc cân bằng nội môi.',
                    example: 'Bộ điều nhiệt máy lạnh hoặc cảm giác đói/no của cơ thể.'
                },
                {
                    term: 'Độ trễ nhận thức (Perception Delay)',
                    definition: 'Khoảng thời gian từ khi biến đổi diễn ra đến khi người quan sát nhận thức được tín hiệu.',
                    example: 'Biến đổi khí hậu hoặc thói quen xấu âm thầm tích lũy.'
                }
            ],
            boundaryConditions: [
                'Đúng trong các hệ thống phức tạp (kinh tế, sinh thái, tâm lý tổ chức).',
                'Không áp dụng cứng nhắc cho các quy trình cơ học đơn giản, nơi nguyên nhân - kết quả là tuyến tính 1:1.'
            ],
            commonMisconceptions: [
                'Nghĩ rằng tư duy hệ thống đồng nghĩa với việc phân tích mọi thứ phức tạp đến mức không thể ra quyết định (tê liệt phân tích).',
                'Đồng nhất độ trễ với sự bế tắc hoặc thất bại.'
            ],
            whatCanBeSkipped: [
                'Các phương trình vi phân mô phỏng động lực học hệ thống trong các tài liệu chuyên ngành.'
            ]
        },
        level3: {
            argumentAnalysis: 'Meadows và Senge chứng minh rằng trực giác con người được tiến hóa để xử lý các mối đe dọa trước mắt (sư tử rượt đuổi) chứ không phải để cảm nhận các hàm mũ hoặc độ trễ dài. Do đó, các chính sách can thiệp ngắn hạn thường tạo ảo giác thành công trước khi hệ thống sụp đổ.',
            simpleExplanations: [
                {
                    concept: 'Độ trễ phản hồi',
                    plainLanguage: 'Giống như khi bạn tắm nước lạnh, bạn xoay cần gạt sang nước nóng. Vì nước nóng cần chạy qua đường ống vài mét nên bạn chưa thấy ấm, bạn lại vặn thêm nữa. Kết quả là nước sôi phun ra làm bạn nhảy dựng lên.',
                    analogy: 'Chiếc vòi hoa sen trong khách sạn lạ.'
                }
            ],
            epistemicDistinctions: {
                facts: ['Hệ thống tự nhiên và kinh tế có các khoảng trễ đo lường được giữa thời điểm can thiệp và biến chuyển đầu ra.'],
                opinions: ['Can thiệp vào niềm tin cốt lõi là điểm đòn bẩy cao nhất.'],
                hypotheses: ['Tập trung vào cấu trúc giúp giảm 80% xung đột trong quản trị nhóm.'],
                inferences: ['Nếu bạn liên tục đổi phương pháp học hoặc kế hoạch mỗi khi không thấy kết quả sau 3 ngày, bạn đang làm tăng dao động của hệ thống thay vì sửa chữa nó.']
            },
            noveltyVsPriorKnowledge: 'Chỉ ra rằng vấn đề hôm nay chính là giải pháp tạm thời của ngày hôm qua.',
            verificationQuestions: [
                'Trong một kế hoạch gần đây của bạn, đâu là khoảng trễ tự nhiên mà bạn đã nóng vội can thiệp quá mức?'
            ]
        },
        actionPlan: {
            corePerspective: 'Khi một nỗ lực đúng đắn chưa mang lại kết quả ngay, đó là do độ trễ tự nhiên của hệ thống chứ không phải lỗi của phương pháp.',
            practicalSignificance: 'Giúp tôi kiềm chế sự bồn chồn muốn đổi giải pháp liên tục khi tập luyện, học tập hoặc làm việc.',
            triggerSituation: 'Khi cảm thấy sốt ruột sau 3-5 ngày bắt đầu một mục tiêu mới mà chưa thấy biến chuyển rõ rệt.',
            concreteAction: 'Quy định một "khoảng thời gian quan sát không can thiệp" (ít nhất 14 ngày) trước khi quyết định thay đổi phương pháp.',
            microVersion: 'Viết ra giấy một câu: "Hệ thống đang trong giai đoạn trễ, tiếp tục duy trì thêm 3 ngày nữa rồi mới đánh giá".',
            verificationSign: 'Không thay đổi lộ trình ít nhất trong 2 tuần đầu tiên dù cảm giác sốt ruột xuất hiện.',
            practiceStatus: 'Đang hình thành thói quen',
            practiceLogs: [
                {
                    id: 'log-sys-1',
                    date: today,
                    note: 'Khi học từ vựng tiếng Anh tuần này chưa thấy nói trôi chảy hơn, đã tự nhắc mình về độ trễ và tiếp tục ôn thẻ thay vì đổi giáo trình.',
                    successLevel: 'Tốt'
                }
            ],
            reflectionPrompt: 'Tôi có vừa vặn quá đà chiếc vòi nước nào trong cuộc sống của mình tuần này không?'
        },
        recallCards: [
            {
                id: 'rc-sys-1',
                itemId: 'k-sys-01',
                itemTitle: 'Tư duy Hệ thống & Độ trễ Phản hồi',
                type: 'main_idea',
                question: 'Tại sao con người thường phản ứng thái quá (overcorrect) trong các hệ thống phức tạp?',
                guidanceHint: 'Hãy nhớ lại ví dụ chiếc vòi hoa sen và khoảng cách thời gian.',
                expectedAnswer: 'Bởi vì có "độ trễ phản hồi" (delay) giữa lúc tác động và lúc kết quả xuất hiện, khiến não bộ lầm tưởng rằng tác động chưa đủ mạnh và tiếp tục can thiệp dồn dập.',
                nextReviewDue: today,
                repetitionStage: 1,
                easeFactor: 2.5,
                consecutiveSuccess: 1
            },
            {
                id: 'rc-sys-2',
                itemId: 'k-sys-01',
                itemTitle: 'Tư duy Hệ thống & Độ trễ Phản hồi',
                type: 'scenario',
                question: 'Bạn bắt đầu ăn kiêng và tập gym 4 ngày nhưng cân nặng chưa giảm 1 lạng nào. Áp dụng tư duy hệ thống, bạn sẽ làm gì?',
                guidanceHint: 'Tránh vòng lặp phản hồi âm bị can thiệp sai thời điểm.',
                expectedAnswer: 'Nhận thức rằng cơ thể đang giữ nước hoặc thích nghi sinh học (độ trễ). Không cắt giảm calo cực đoan ngay, kiên trì duy trì kế hoạch đủ ít nhất 2-3 tuần rồi mới đo lường lại.',
                nextReviewDue: today,
                repetitionStage: 0,
                easeFactor: 2.5,
                consecutiveSuccess: 0
            }
        ],
        understandingStatus: 'Đã áp dụng thực tế',
        tags: ['Tư duy hệ thống', 'Độ trễ', 'Ra quyết định', 'Mô hình tư duy']
    },
    {
        id: 'k-hab-02',
        title: 'Thiết kế Môi trường & Thói quen Vi mô (Atomic Habits & Choice Architecture)',
        author: 'James Clear & B.J. Fogg',
        sourceType: 'note',
        dateAdded: today,
        domain: 'Tâm lý & Hành vi',
        purpose: 'Ứng dụng thực tế',
        complexity: 'Cơ bản',
        estimatedReadingTimeMinutes: 4,
        provenanceQuotes: [
            {
                text: 'Bạn không vươn lên tới tầm cao của các mục tiêu, bạn rơi xuống ngang mức các hệ thống của mình. Môi trường là bàn tay vô hình nhào nặn hành vi con người.',
                location: 'Chương 6: Động lực bị thổi phồng, Môi trường quan trọng hơn',
                context: 'Phân tích vì sao ý chí là tài nguyên hữu hạn'
            }
        ],
        level1: {
            mainThesis: 'Dựa vào ý chí để duy trì kỷ luật là chiến lược tồi; tối ưu hóa không gian xung quanh để biến hành vi tốt thành lựa chọn ít ma sát nhất.',
            whyItMatters: 'Chấm dứt việc tự trách bản thân lười biếng và chuyển sang tư duy thiết kế kỹ sư môi trường sống.',
            shouldReadDeepOrSkip: 'Đáng đọc sâu',
            recommendationReason: 'Có tính ứng dụng tức thì cho bất kỳ ai đang muốn bỏ trì hoãn.',
            singleTakeaway: 'Muốn làm một việc, hãy giảm ma sát khởi đầu xuống dưới 20 giây; muốn bỏ một việc, tăng ma sát lên trên 20 giây.'
        },
        level2: {
            coreSummary: 'Hành vi con người tuân theo nguyên lý năng lượng tối thiểu (Law of Least Effort). Thay vì cố gắng tạo động lực cao ngút trời, hãy thiết kế các gợi ý thị giác rõ ràng và thu nhỏ hành động ban đầu đến mức không thể từ chối (quy tắc 2 phút).',
            keyPoints: [
                {
                    title: 'Ý chí là cơ bắp dễ kiệt sức',
                    explanation: 'Mỗi quyết định trong ngày đều tiêu hao glucose và khả năng tự chủ của vỏ não trước trán.',
                    reasoning: 'Nếu phải chiến đấu với sự cám dỗ liên tục, bạn chắc chắn sẽ thua vào buổi tối.'
                },
                {
                    title: 'Ma sát quyết định hành vi (Friction Engineering)',
                    explanation: 'Khoảng cách vài bước chân hoặc vài giây mở khóa điện thoại đủ để ngăn chặn hoặc kích hoạt một thói quen.',
                    reasoning: 'Não bộ tự động chọn con đường tiêu hao ít calo nhất.'
                },
                {
                    title: 'Gắn kết thói quen (Habit Stacking)',
                    explanation: 'Ghép một thói quen mới vào ngay sau một thói quen cũ đã vững chắc: "Sau khi [Hành động hiện tại], tôi sẽ [Hành động mới]".',
                    reasoning: 'Tận dụng các mạng lưới thần kinh đã sẵn sàng thay vì xây dựng từ số 0.'
                }
            ],
            conceptsAndPrinciples: [
                {
                    term: 'Kiến trúc lựa chọn (Choice Architecture)',
                    definition: 'Cách sắp đặt bối cảnh vật lý để điều hướng hành vi một cách tự nhiên mà không cần ép buộc.',
                    example: 'Đặt đĩa trái cây tươi ngay giữa bàn làm việc thay vì bánh kẹo trong tủ kính.'
                },
                {
                    term: 'Quy tắc 2 phút (2-Minute Rule)',
                    definition: 'Khi bắt đầu một thói quen mới, hãy giới hạn nó trong thời gian dưới 2 phút để vượt qua sức ỳ ban đầu.',
                    example: 'Đọc 1 trang sách thay vì mục tiêu đọc 1 chương.'
                }
            ],
            boundaryConditions: [
                'Cực kỳ hiệu quả với các hành vi lặp lại hằng ngày (ăn uống, học tập, dọn dẹp).',
                'Không thể thay thế hoàn toàn cho tư duy chiến lược sâu hoặc các quyết định đạo đức phức tạp.'
            ],
            commonMisconceptions: [
                'Nghĩ rằng chỉ cần mua sổ tay đẹp hoặc công cụ tốt là môi trường đã được tối ưu.',
                'Nhầm lẫn giữa việc "lên kế hoạch" và "thực hiện hành động".'
            ],
            whatCanBeSkipped: [
                'Các câu chuyện lịch sử về đội đua xe đạp nước Anh trong phần mở đầu sách.'
            ]
        },
        level3: {
            argumentAnalysis: 'Clear kết hợp nghiên cứu hành vi của Skinner, Kahneman và Duhigg để chứng minh thói quen là giải pháp tự động mà não bộ học được để giải quyết một vấn đề trong quá khứ. Thay đổi bản sắc (Identity-based habits) bền vững hơn thay đổi kết quả (Outcome-based).',
            simpleExplanations: [
                {
                    concept: 'Giảm ma sát',
                    plainLanguage: 'Nếu bạn để cây đàn guitar cất trong bao da trên gác xép, bạn sẽ không bao giờ tập. Nếu bạn cắm sẵn đàn trên giá ngay cạnh ghế sofa, bạn sẽ cầm lên gảy mỗi ngày.',
                    analogy: 'Dòng nước chảy qua khe rãnh mòn.'
                }
            ],
            epistemicDistinctions: {
                facts: ['Bộ não chiếm 2% khối lượng cơ thể nhưng tiêu thụ 20% năng lượng, do đó cơ chế tự động hóa (thói quen) là thiết yếu để sinh tồn.'],
                opinions: ['Chỉ cần 1% cải thiện mỗi ngày sẽ tạo nên sự thay đổi 37 lần trong một năm.'],
                hypotheses: ['Việc tuyên bố danh tính mới (Tôi là người đọc sách) tạo động lực gấp đôi việc đặt mục tiêu số lượng.'],
                inferences: ['Nếu bạn liên tục lướt mạng xã hội khi ngồi vào bàn, vấn đề không phải do bạn yếu đuối mà do điện thoại đang nằm trong tầm mắt.']
            },
            noveltyVsPriorKnowledge: 'Chuyển trọng tâm từ "Động lực nội tại" sang "Kỹ thuật không gian vật lý".',
            verificationQuestions: [
                'Vật cản vật lý lớn nhất giữa bạn và việc học tập ngay lúc này là gì?'
            ]
        },
        actionPlan: {
            corePerspective: 'Tôi không cần trở thành một người siêu phàm với ý chí thép; tôi chỉ cần thiết kế phòng làm việc thông minh hơn.',
            practicalSignificance: 'Chấm dứt việc mang điện thoại vào giường ngủ hoặc đặt cạnh máy tính khi cần làm việc sâu.',
            triggerSituation: 'Khi chuẩn bị bắt đầu phiên làm việc sâu 45 phút.',
            concreteAction: 'Để điện thoại ở một phòng khác hoặc trong ngăn kéo đóng kín trước khi mở máy tính.',
            microVersion: 'Lật úp màn hình điện thoại và đẩy xa ra khỏi tầm với của cánh tay (mất 2 giây).',
            verificationSign: 'Không chạm vào điện thoại trong suốt 30 phút làm việc liên tục.',
            practiceStatus: 'Đã duy trì tương đối ổn định',
            practiceLogs: [
                {
                    id: 'log-hab-1',
                    date: today,
                    note: 'Đã cất điện thoại vào ba lô khi đọc tài liệu sáng nay, tập trung hoàn toàn không bị xao nhãng.',
                    successLevel: 'Tốt'
                }
            ],
            reflectionPrompt: 'Môi trường hôm nay đã giúp tôi hay chống lại tôi?'
        },
        recallCards: [
            {
                id: 'rc-hab-1',
                itemId: 'k-hab-02',
                itemTitle: 'Thiết kế Môi trường & Thói quen Vi mô',
                type: 'principle',
                question: 'Tại sao việc tăng ma sát (friction) lại là công cụ cai nghiện thói quen xấu tốt hơn ý chí?',
                guidanceHint: 'Hãy nghĩ về xu hướng tiêu hao năng lượng tối thiểu của não bộ.',
                expectedAnswer: 'Bởi vì não bộ ưu tiên con đường ít tốn calo nhất. Khi bạn tăng ma sát (ví dụ rút dây nguồn tivi, đặt mật khẩu phức tạp), sự trì hoãn tự nhiên của não bộ sẽ ngăn chặn xung lực bộc phát.',
                nextReviewDue: today,
                repetitionStage: 2,
                easeFactor: 2.6,
                consecutiveSuccess: 2
            }
        ],
        understandingStatus: 'Đã áp dụng thực tế',
        tags: ['Thói quen', 'Hành vi', 'Năng suất', 'Tâm lý học']
    },
    {
        id: 'k-cog-03',
        title: 'Độ khó Mong muốn & Ôn tập Chủ động (Desirable Difficulties & Retrieval Practice)',
        author: 'Robert A. Bjork & Henry L. Roediger III (Make It Stick)',
        sourceType: 'note',
        dateAdded: today,
        domain: 'Sức khỏe & Khoa học',
        purpose: 'Nghiên cứu sâu',
        complexity: 'Trung bình',
        estimatedReadingTimeMinutes: 5,
        provenanceQuotes: [
            {
                text: 'Cảm giác học tập trôi chảy và dễ dàng thường là dấu hiệu của sự ghi nhớ nông cạn. Chính nỗ lực chật vật để nhớ lại từ trong não bộ mới là điều tái cấu trúc đường mòn thần kinh.',
                location: 'Make It Stick - Chương 3: Ảo tưởng về sự thành thạo',
                context: 'Phê phán phương pháp đọc lại nhiều lần (re-reading) và gạch chân (highlighting)'
            }
        ],
        level1: {
            mainThesis: 'Đọc lại nhiều lần và gạch chân tạo ra "ảo giác hiểu biết" (Fluency Illusion); cách duy nhất để chuyển thông tin vào trí nhớ dài hạn là buộc não phải tự truy xuất (Active Recall) và ngắt quãng thời gian (Spaced Repetition).',
            whyItMatters: 'Giúp bạn tiết kiệm 70% thời gian học vô bổ và nhớ được kiến thức suốt nhiều năm thay vì quên sạch sau 1 tuần.',
            shouldReadDeepOrSkip: 'Đáng đọc sâu',
            recommendationReason: 'Đây chính là nền tảng khoa học cốt lõi của tính năng ôn tập trong Personal Knowledge OS.',
            singleTakeaway: 'Khi học mà thấy khó và phải vắt óc nhớ lại, đó không phải là bạn dốt, mà là não bộ đang thực sự tạo liên kết thần kinh bền vững.'
        },
        level2: {
            coreSummary: 'Nghiên cứu nhận thức của Bjork phân biệt giữa Hiệu suất tức thì (Current Performance) và Khả năng lưu trữ thực tế (Storage Strength). Các phương pháp học tập dễ chịu (như đọc lại thụ động, nghe giảng thụ động) cho điểm số kiểm tra ngay sau đó rất cao nhưng rơi rụng 90% sau 30 ngày. Ngược lại, "độ khó mong muốn" (desirable difficulties) làm chậm tốc độ tiếp thu ban đầu nhưng tạo trí nhớ dài hạn siêu vững.',
            keyPoints: [
                {
                    title: 'Hiệu ứng kiểm tra (Testing Effect)',
                    explanation: 'Làm bài kiểm tra hoặc tự hỏi mình không chỉ là công cụ đo lường, nó chính là công cụ học tập mạnh mẽ nhất.',
                    reasoning: 'Mỗi lần truy xuất thành công, đường mòn tiếp cận kiến thức đó được mở rộng thêm.'
                },
                {
                    title: 'Ôn tập ngắt quãng (Spaced Retrieval)',
                    explanation: 'Chờ cho đến khi kiến thức bắt đầu hơi phai mờ rồi mới gợi nhớ lại mang lại hiệu quả gấp bội so với học dồn (cramming).',
                    reasoning: 'Bộ não cần tín hiệu "kiến thức này có giá trị tái sử dụng" để quyết định không xóa trong lúc ngủ.'
                },
                {
                    title: 'Học xen kẽ (Interleaving)',
                    explanation: 'Xáo trộn nhiều dạng bài hoặc nhiều chủ đề khác nhau thay vì làm mãi một dạng quen tay.',
                    reasoning: 'Buộc não phải liên tục rèn luyện kỹ năng phân biệt (discrimination) bối cảnh phù hợp.'
                }
            ],
            conceptsAndPrinciples: [
                {
                    term: 'Độ khó mong muốn (Desirable Difficulties)',
                    definition: 'Những trở ngại cố ý trong quá trình học khiến nỗ lực tăng lên, từ đó gia tăng độ bám sâu của tri thức.',
                    example: 'Đóng sách lại và tự viết tóm tắt 3 ý chính trên giấy trắng.'
                },
                {
                    term: 'Ảo giác trôi chảy (Fluency Illusion)',
                    definition: 'Sự nhầm lẫn giữa việc "nhận ra mặt chữ khi nhìn thấy" với việc "có thể nhớ lại khi cần giải quyết vấn đề".',
                    example: 'Đọc lại slide bài giảng thấy rất quen thuộc nên tưởng rằng mình đã hiểu hết.'
                }
            ],
            boundaryConditions: [
                'Chỉ có tác dụng khi người học đã có hiểu biết nền tảng sơ bộ để có thể truy xuất.',
                'Độ khó phải ở mức "mong muốn" (vùng phát triển gần ZPD), nếu quá khó đến mức không thể nhớ gì sẽ gây bất lực và bỏ cuộc.'
            ],
            commonMisconceptions: [
                'Nghĩ rằng highlight màu mè khắp trang sách giúp nhớ lâu hơn.',
                'Nghĩ rằng quên một chút là dấu hiệu suy giảm trí nhớ (thực ra việc bắt đầu quên là điều kiện tiên quyết để việc ôn tập có hiệu quả).'
            ],
            whatCanBeSkipped: [
                'Danh sách thống kê chỉ số p-value của các thử nghiệm tâm lý học nhận thức trong phòng thí nghiệm.'
            ]
        },
        level3: {
            argumentAnalysis: 'Bjork đưa ra mô hình New Theory of Disuse: Kiến thức trong não không tự nhiên bị xóa, chỉ có Retrieval Strength (sức mạnh truy xuất) giảm dần nếu không dùng, trong khi Storage Strength (sức mạnh lưu trữ) là vĩnh viễn. Việc truy xuất trong tình trạng khó khăn sẽ tăng vọt cả hai chỉ số.',
            simpleExplanations: [
                {
                    concept: 'Active Recall',
                    plainLanguage: 'Giống như mở đường mòn trong rừng rậm. Nếu bạn đi trực thăng thả xuống (nhìn đáp án), bạn không bao giờ biết đường đi. Nếu bạn tự cầm dao phát quang cỏ dại đi từ điểm A đến điểm B, lần sau bạn sẽ tìm đường cực nhanh.',
                    analogy: 'Đường mòn trong rừng cây.'
                }
            ],
            epistemicDistinctions: {
                facts: ['Hàng trăm nghiên cứu đối chứng ngẫu nhiên (RCT) khẳng định Testing Effect vượt trội hơn Re-reading về khả năng nhớ lại sau 1 tuần đến 6 tháng.'],
                opinions: ['Mọi trường học nên xóa bỏ cách học thuộc lòng truyền thống.'],
                hypotheses: ['Khoảng thời gian ngắt quãng tối ưu tuân theo hàm số mũ tỉ lệ với độ khó của khái niệm.'],
                inferences: ['Nếu bạn chỉ đọc tài liệu mà không tự trả lời câu hỏi ôn tập trong app này, bạn sẽ quên 80% trong vòng 7 ngày tới.']
            },
            noveltyVsPriorKnowledge: 'Chứng minh rằng "cảm giác học dễ dàng" là kẻ thù số 1 của trí nhớ dài hạn.',
            verificationQuestions: [
                'Hãy gấp màn hình lại trong 30 giây và nói to tên của 3 phương pháp ghi nhớ khoa học vừa đọc.'
            ]
        },
        actionPlan: {
            corePerspective: 'Tôi sẽ không bao giờ chỉ đọc lướt một tài liệu rồi tưởng là mình đã sở hữu nó; tôi phải tự chất vấn mình.',
            practicalSignificance: 'Giúp tôi biến mỗi bài viết đọc được thành 1-2 câu hỏi flashcard trong hệ thống.',
            triggerSituation: 'Mỗi khi vừa đọc xong một bài viết hay hoặc xem xong một video sâu sắc.',
            concreteAction: 'Tự đặt 1 câu hỏi kiểm tra và nhắm mắt trả lời thử trước khi đóng tab trình duyệt.',
            microVersion: 'Nói thầm 1 câu tóm tắt quan trọng nhất theo cách hiểu của một đứa trẻ 10 tuổi (30 giây).',
            verificationSign: 'Có ít nhất 1 thẻ nhớ lại được hoàn thành trong phiên ôn tập mỗi ngày.',
            practiceStatus: 'Đã duy trì tương đối ổn định',
            practiceLogs: [
                {
                    id: 'log-cog-1',
                    date: today,
                    note: 'Đã ôn 3 thẻ trong bộ thẻ hôm nay, tự giải thích được khái niệm thay vì chỉ lướt qua mặt chữ.',
                    successLevel: 'Tốt'
                }
            ],
            reflectionPrompt: 'Hôm nay tôi đã cho não bộ chút "độ khó mong muốn" nào chưa hay chỉ thụ động tiêu thụ nội dung?'
        },
        recallCards: [
            {
                id: 'rc-cog-1',
                itemId: 'k-cog-03',
                itemTitle: 'Độ khó Mong muốn & Ôn tập Chủ động',
                type: 'critical',
                question: 'Tại sao việc đọc lại (re-reading) và highlight tài liệu lại là cái bẫy nguy hiểm cho người tự học?',
                guidanceHint: 'Phân biệt giữa nhận biết (recognition) và truy xuất tự do (free recall).',
                expectedAnswer: 'Bởi vì nó tạo ra "Ảo giác trôi chảy" (Fluency Illusion): mắt thấy quen thuộc nên não lầm tưởng là mình đã nắm vững, nhưng khi vào thực tế không có tài liệu trước mặt thì não hoàn toàn không thể tự nhớ ra.',
                nextReviewDue: today,
                repetitionStage: 2,
                easeFactor: 2.6,
                consecutiveSuccess: 2
            }
        ],
        understandingStatus: 'Đã tự giải thích được',
        tags: ['Khoa học nhận thức', 'Ghi nhớ', 'Học tập chủ động', 'Active Recall']
    },
    {
        id: 'k-prob-04',
        title: 'Tư duy Xác suất & Phân bổ Bất đối xứng (Probabilistic Thinking & Asymmetric Payoffs)',
        author: 'Daniel Kahneman & Nassim Nicholas Taleb',
        sourceType: 'note',
        dateAdded: today,
        domain: 'Kinh tế & Ra quyết định',
        purpose: 'Ứng dụng thực tế',
        complexity: 'Chuyên sâu',
        estimatedReadingTimeMinutes: 6,
        provenanceQuotes: [
            {
                text: 'Đừng nhìn vào việc bạn đúng hay sai thường xuyên bao nhiêu, hãy nhìn vào việc bạn được bao nhiêu khi đúng và mất bao nhiêu khi sai.',
                location: 'Skin in the Game & Antifragile',
                context: 'Quy tắc vàng của việc ra quyết định dưới điều kiện bất định'
            }
        ],
        level1: {
            mainThesis: 'Cuộc sống không vận hành theo kết quả chắc chắn mà theo phân phối xác suất; người ra quyết định khôn ngoan tìm kiếm các cơ hội có rủi ro hữu hạn nhưng tiềm năng không giới hạn (bất đối xứng lồi).',
            whyItMatters: 'Tránh những sai lầm chết người phá hủy toàn bộ tài sản hay uy tín, đồng thời biết nắm bắt những cơ hội đổi đời.',
            shouldReadDeepOrSkip: 'Đáng đọc sâu',
            recommendationReason: 'Giúp giải phóng bạn khỏi hội chứng ám ảnh sự hoàn hảo và sợ sai lầm nhỏ.',
            singleTakeaway: 'Hãy chấp nhận nhiều thất bại nhỏ, rẻ tiền để đổi lấy một vài thành công khổng lồ có thể thay đổi cục diện.'
        },
        level2: {
            coreSummary: 'Tư duy xác suất đòi hỏi phải tách biệt giữa Chất lượng Quyết định (Decision Quality) và Kết quả Ngắn hạn (Outcome). Một quyết định tốt vẫn có thể mang lại kết quả xấu do yếu tố ngẫu nhiên, và ngược lại. Chiến lược Barbell (Quả tạ) của Taleb đề xuất: 90% cực kỳ thận trọng để tránh nguy cơ phá sản, 10% cực kỳ mạo hiểm vào các cơ hội có tiềm năng bùng nổ.',
            keyPoints: [
                {
                    title: 'Tách rời quyết định và kết quả (Outcome Bias)',
                    explanation: 'Đừng đánh giá một quyết định là đúng hay sai chỉ dựa trên kết quả cuối cùng.',
                    reasoning: 'Lái xe lúc say rượu nhưng về nhà an toàn không có nghĩa đó là một quyết định thông minh.'
                },
                {
                    title: 'Bất đối xứng lồi (Convex Asymmetry)',
                    explanation: 'Cấu trúc nơi phần thưởng tiềm năng lớn hơn rất nhiều so với tổn thất tối đa có thể xảy ra.',
                    reasoning: 'Nếu mất: mất 1 đồng. Nếu được: được 100 đồng. Hãy thử nghiệm nhiều lần nhất có thể.'
                },
                {
                    title: 'Rủi ro tàn khốc (Ruin Risk) là điều cấm kỵ',
                    explanation: 'Không bao giờ tham gia một trò chơi có xác suất dù chỉ 1% dẫn đến sự xóa sổ hoàn toàn (chết, phá sản, tù tội).',
                    reasoning: 'Trong xác suất nhân dồn, chỉ cần một số 0 là toàn bộ kết quả trở về 0.'
                }
            ],
            conceptsAndPrinciples: [
                {
                    term: 'Chiến lược quả tạ (Barbell Strategy)',
                    definition: 'Sự kết hợp giữa hai thái cực: siêu an toàn ở một đầu và đầu tư rủi ro nhỏ nhưng tiềm năng lớn ở đầu kia, tránh vùng giữa tầm thường.',
                    example: 'Giữ công việc ổn định trang trải cuộc sống và dành buổi tối làm dự án khởi nghiệp sáng tạo.'
                },
                {
                    term: 'Giá trị kỳ vọng (Expected Value)',
                    definition: 'Tổng các kết quả có thể xảy ra nhân với xác suất tương ứng của từng kết quả.',
                    example: 'EV = (Xác suất thắng × Tiền thắng) - (Xác suất thua × Tiền thua).'
                }
            ],
            boundaryConditions: [
                'Đòi hỏi có đủ số lần thử (Law of Large Numbers) để lợi thế xác suất phát huy.',
                'Không áp dụng được khi bạn không có quyền lựa chọn hoặc không đủ nguồn lực để vượt qua chuỗi thua ban đầu.'
            ],
            commonMisconceptions: [
                'Nghĩ rằng tư duy xác suất là phải tính toán số liệu chính xác từng phần trăm (thực chất chỉ cần ước lượng biên độ và tương quan bất đối xứng).',
                'Nhầm lẫn giữa mạo hiểm thông minh với đánh bạc mù quáng.'
            ],
            whatCanBeSkipped: [
                'Các chứng minh toán học phức tạp về phân phối đuôi gai (Fat-tailed distributions).'
            ]
        },
        level3: {
            argumentAnalysis: 'Kahneman chỉ ra các thiên kiến nhận thức cơ bản như Loss Aversion (nỗi đau mất mát gấp đôi niềm vui chiến thắng) và Base Rate Neglect (bỏ qua xác suất nền). Taleb mở rộng rằng các nhà thống kê thường phạm sai lầm coi thế giới là phân phối chuẩn (Gaussian) thay vì thế giới của những Sự kiện Thiên Nga Đen.',
            simpleExplanations: [
                {
                    concept: 'Bất đối xứng có lợi',
                    plainLanguage: 'Giống như việc bạn gửi hồ sơ ứng tuyển vào một học bổng danh giá hoặc nhắn tin mời một chuyên gia uống cà phê. Nếu họ từ chối, bạn chỉ mất 5 phút (tổn thất cực nhỏ). Nếu họ đồng ý, sự nghiệp bạn có thể bước sang trang mới (lợi ích khổng lồ).',
                    analogy: 'Mua vé hòa nhạc có thể trúng giải độc đắc với giá 1 cốc trà sữa.'
                }
            ],
            epistemicDistinctions: {
                facts: ['Não người không tiến hóa tự nhiên để cảm nhận xác suất phi tuyến tính.'],
                opinions: ['Phần lớn các bằng cấp kinh tế hiện đại không giúp ích gì cho việc quản trị rủi ro thực tế.'],
                hypotheses: ['95% thành tựu đột phá của nhân loại đến từ các tác động bất đối xứng không lường trước.'],
                inferences: ['Nếu bạn từ chối thử một kỹ năng mới chỉ vì sợ bị từ chối hoặc ngại ngùng, bạn đang bỏ qua một cơ hội bất đối xứng lồi hoàn hảo.']
            },
            noveltyVsPriorKnowledge: 'Chuyển trọng tâm từ "Dự đoán tương lai" sang "Định vị bản thân để hưởng lợi từ sự bất định".',
            verificationQuestions: [
                'Có hành động nào bạn đang trì hoãn chỉ vì sợ một rủi ro cực nhỏ mà quên mất tiềm năng to lớn của nó?'
            ]
        },
        actionPlan: {
            corePerspective: 'Tôi sẽ tìm kiếm những canh bạc nhỏ có rủi ro kiểm soát được nhưng tiềm năng không giới hạn.',
            practicalSignificance: 'Chấm dứt việc do dự khi muốn viết bài chia sẻ, gửi email kết nối hoặc thử nghiệm một ý tưởng sản phẩm.',
            triggerSituation: 'Khi ngập ngừng trước một cơ hội vì sợ thất bại hoặc sợ mất mặt.',
            concreteAction: 'Tự hỏi: "Nếu điều tệ nhất xảy ra, mình có phá sản hay chết không? Nếu không, cái giá phải trả tối đa là gì?" và thực hiện ngay.',
            microVersion: 'Gửi 1 tin nhắn hoặc 1 dòng email thăm dò cơ hội trong 2 phút.',
            verificationSign: 'Thực hiện ít nhất 1 thử nghiệm bất đối xứng mỗi tuần.',
            practiceStatus: 'Đã lên kế hoạch',
            practiceLogs: [],
            reflectionPrompt: 'Canh bạc nhỏ nào tuần này đã mang lại cho tôi bài học hoặc cơ hội mới?'
        },
        recallCards: [
            {
                id: 'rc-prob-1',
                itemId: 'k-prob-04',
                itemTitle: 'Tư duy Xác suất & Phân bổ Bất đối xứng',
                type: 'main_idea',
                question: 'Tại sao việc "đúng hay sai thường xuyên bao nhiêu" không quan trọng bằng "bất đối xứng khi đúng/sai"?',
                guidanceHint: 'Hãy nghĩ về việc đúng 99 lần được 1 đồng nhưng sai 1 lần mất sạch tài sản.',
                expectedAnswer: 'Bởi vì giá trị kỳ vọng phụ thuộc vào độ lớn của phần thưởng/tổn thất (payoff). Bạn có thể sai 9 lần (mỗi lần mất 1 đồng) nhưng chỉ cần đúng 1 lần (được 100 đồng) thì tổng thể bạn vẫn thắng lớn.',
                nextReviewDue: today,
                repetitionStage: 1,
                easeFactor: 2.5,
                consecutiveSuccess: 1
            }
        ],
        understandingStatus: 'Đã hiểu sơ bộ',
        tags: ['Ra quyết định', 'Xác suất', 'Rủi ro', 'Kinh tế', 'Tư duy']
    }
];
export const INITIAL_KNOWLEDGE_LINKS = [
    {
        id: 'link-01',
        sourceId: 'k-sys-01',
        targetId: 'k-hab-02',
        sourceTitle: 'Tư duy Hệ thống & Độ trễ Phản hồi',
        targetTitle: 'Thiết kế Môi trường & Thói quen Vi mô',
        relationshipType: 'Nguyên lý chung - Ca cụ thể',
        conceptA: 'Độ trễ phản hồi (Feedback Delay) trong hệ thống',
        conceptB: 'Thung lũng thất vọng (Valley of Disappointment) khi xây dựng thói quen',
        commonality: 'Cả hai đều giải thích hiện tượng: kết quả hữu hình luôn trễ nhịp so với nỗ lực đầu vào, khiến con người dễ nản lòng và từ bỏ ngay trước điểm bùng phát.',
        whyUseful: 'Khi hiểu rằng thung lũng thất vọng của thói quen chính là một biểu hiện cụ thể của quy luật độ trễ hệ sinh thái, người học sẽ có lòng kiên nhẫn dựa trên khoa học chứ không phải chịu đựng mù quáng.',
        limitation: 'Hệ thống sinh thái có thể chứa hàng triệu biến số ngẫu nhiên, trong khi thói quen cá nhân bị chi phối trực tiếp hơn bởi môi trường phòng ốc và thói quen thần kinh.',
        newInsightOrQuestion: 'Làm thế nào để thiết kế các chỉ số phản hồi nhân tạo tức thì (short-circuiting delays) để não bộ không bị mất kiên nhẫn trong giai đoạn trễ tự nhiên?',
        isHypothesis: false
    },
    {
        id: 'link-02',
        sourceId: 'k-cog-03',
        targetId: 'k-prob-04',
        sourceTitle: 'Độ khó Mong muốn & Ôn tập Chủ động',
        targetTitle: 'Tư duy Xác suất & Phân bổ Bất đối xứng',
        relationshipType: 'Mô hình tư duy chung',
        conceptA: 'Ảo giác trôi chảy (Fluency Illusion)',
        conceptB: 'Thiên kiến kết quả (Outcome Bias) & Ảo tưởng kiểm soát',
        commonality: 'Cả hai đều phơi bày xu hướng của não bộ trong việc lấy sự dễ chịu trước mắt làm thước đo cho năng lực thật sự hoặc độ chính xác khách quan.',
        whyUseful: 'Nhận diện được cơ chế tự lừa dối của tâm trí ở cả hai lĩnh vực: học tập (tưởng mình biết rồi) và kinh doanh/đầu tư (tưởng mình tài giỏi khi may mắn).',
        limitation: 'Ảo giác trôi chảy giải quyết qua Active Recall cá nhân, trong khi Outcome Bias đòi hỏi quy trình phân tích dữ liệu lịch sử và xác suất thống kê khách quan.',
        newInsightOrQuestion: 'Có thể áp dụng phương pháp "Stress-test" (kiểm tra áp lực) của quản trị rủi ro vào bài kiểm tra trí nhớ như thế nào để đập tan ảo giác trôi chảy?',
        isHypothesis: false
    },
    {
        id: 'link-03',
        sourceId: 'k-hab-02',
        targetId: 'k-cog-03',
        sourceTitle: 'Thiết kế Môi trường & Thói quen Vi mô',
        targetTitle: 'Độ khó Mong muốn & Ôn tập Chủ động',
        relationshipType: 'Mâu thuẫn/Phản biện',
        conceptA: 'Quy tắc năng lượng tối thiểu (Giảm ma sát để hành động dễ nhất)',
        conceptB: 'Độ khó mong muốn (Cố tình tăng ma sát để ghi nhớ sâu nhất)',
        commonality: 'Có vẻ đối lập nhau: một bên khuyên làm cho mọi thứ thật dễ dàng, một bên khuyên làm cho mọi thứ chật vật khó khăn.',
        whyUseful: 'Phân định rõ ràng ranh giới: Giảm ma sát cho khâu KHỞI ĐẦU hành động (mở sách, mở app, ngồi vào bàn), nhưng TĂNG ma sát cho khâu XỬ LÝ NHẬN THỨC (tự truy xuất, tư duy độc lập).',
        limitation: 'Nếu tăng ma sát cả ở khâu bắt đầu, người dùng sẽ trì hoãn. Nếu giảm ma sát cả ở khâu xử lý, người dùng sẽ rơi vào ảo giác hiểu biết.',
        newInsightOrQuestion: 'Làm thế nào để tạo ra một "Giao diện siêu nhẹ để bắt đầu nhưng Thử thách nhận thức siêu sâu khi đã vào guồng"?',
        isHypothesis: false
    }
];
