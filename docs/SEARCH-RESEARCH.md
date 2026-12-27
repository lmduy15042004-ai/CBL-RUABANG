# Tìm câu hỏi trên nhiều bộ đề trong Cỏ Ba Lá

**Đề xuất đầu tiên** là tìm trực tiếp trong các bộ đề đã tải mà người dùng được phép xem. Hiển thị phạm vi “Các bộ đề trên thiết bị” và số bộ đã xét. Khi mất mạng hoặc chưa đồng bộ xong, kết quả trống chỉ có nghĩa là chưa tìm thấy trong phạm vi đó. Cách này phù hợp với [thiết kế đồng bộ](SYNC.md) và không cần gọi máy chủ theo từng lần gõ.

## Người học cần tìm được đúng câu và quay lại đúng chỗ

[Anki](https://docs.ankiweb.net/manual/searching) cho phép giới hạn theo bộ thẻ và trường dữ liệu. [Obsidian](https://obsidian.md/help/plugins/search) phân biệt đường dẫn với nội dung và hỗ trợ tìm cụm từ trong ngoặc kép. Có thể áp dụng hai nguyên tắc này bằng bộ lọc hiển thị sẵn.

- Mặc định tìm trong thân câu, phương án, đáp án tham khảo, đáp án nhóm và lời giải. Cho phép thu hẹp theo môn, bộ đề và trường. Dùng tên bộ đề để lọc, tránh trả về mọi câu chỉ vì tên bộ đề chứa từ khóa.
- Ví dụ, với `"suy tim" kali`, yêu cầu cụm “suy tim” nằm trọn trong một trường và “kali” xuất hiện trong cùng câu hỏi. Không nối cuối phương án A với đầu B thành một cụm.
- Mỗi kết quả ghi tên bộ, số câu và đoạn khớp với nhãn như “Phương án E”. Gom nhiều lần khớp trong cùng câu thành một kết quả. Định vị bằng cặp `quizId` và `questionId`, tra lại số thứ tự khi mở. Giữ truy vấn và vị trí cuộn khi quay lại. Xem trước không thay đổi tiến độ.

## Phạm vi dữ liệu và quyền xem

Trong [quiz-module.js](../quiz-module.js), `openManageQuizQuestionsModal` và `renderQuizResultScreen` tìm trong một bộ, liệt kê A–D và dùng các trường khác nhau. Hàm `quizOptionKeys` hỗ trợ cả E và F. Nên dùng hàm này để lấy nội dung từng phương án và giữ riêng từng trường.

Chỉ đưa trường được phép đọc vào bước tìm, đếm, xếp hạng và tạo đoạn trích. Theo quyết định ngày 28/12/2026, người học được tra cứu đáp án tham khảo, lựa chọn nhóm và lời giải ngay cả trước khi làm xong. Bản xem chỉ đọc không thay đổi điều kiện vào phòng làm đề chung. Loại bài làm cá nhân, dữ liệu ảnh và nội dung Thư viện khỏi chỉ mục.

Với đề `personalFirst`, [pqCanReview](../quiz-personal.js) xét tiến độ của chính người dùng. Quyền vào phần ôn nhóm có điều kiện riêng theo [quy tắc học](SYNC.md). [Chính sách bài làm cá nhân](../quiz-personal.sql) áp dụng cho bảng bài làm. Cần kiểm tra riêng quyền đọc dữ liệu đề nếu chuyển tìm kiếm lên máy chủ. [Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security) mô tả cách kết hợp quyền truy cập bảng và chính sách từng hàng. Chưa xác minh cấu hình triển khai thực tế.

Khi đổi dự án, tài khoản hoặc thành viên, xóa kết quả và bỏ qua phản hồi cũ. Khi sửa, xóa hoặc nhận cập nhật từ đồng bộ, lấy lại câu từ trạng thái hiện hành. Nếu câu đã mất quyền xem, đóng phần xem trước và cập nhật số đếm.

## Tiếng Việt và ký hiệu y khoa

Giữ nguyên văn bản để hiển thị. So sánh trước với bản NFC, sau đó dùng [hàm normalize của ứng dụng](../app.js) để tìm không dấu, gồm cả chuyển đ thành d. Ví dụ, `duong huyet` tìm được “đường huyết”. Nếu người dùng nhập dấu, xếp kết quả đúng dấu trước. Do [chuẩn hóa Unicode](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/normalize) có thể đổi độ dài chuỗi, cần ánh xạ vị trí về văn bản gốc trước khi tô sáng.

Giữ dấu cộng, dấu trừ, dấu thập phân và đơn vị trong truy vấn. So khớp trọn ký hiệu hoặc số, tránh để `K+` khớp `K-` hay `5 mg` khớp `0,5 mg`. Không tự sửa gần đúng số, liều, đơn vị hoặc chữ viết tắt. Đây là quy tắc tìm chuỗi đề xuất, không suy diễn tương đương y khoa.

## Khi nào cần đổi công cụ?

| Phương án | Khả năng và điều kiện lựa chọn |
|---|---|
| Quét cục bộ | Dùng làm mốc đo. Chuẩn bị sẵn văn bản đã chuẩn hóa khi nội dung thay đổi. Chỉ dựng các dòng kết quả đang hiển thị. |
| [MiniSearch](https://lucaong.github.io/minisearch/) | Chỉ mục trong bộ nhớ, dùng ngoại tuyến, hỗ trợ tiền tố và trọng số theo trường. Thử nếu quét chậm. Đo thêm thời gian dựng chỉ mục và bộ nhớ. Kiểm tra cách tách ký hiệu trước khi dùng. |
| [Fuse.js](https://www.fusejs.io/api/options.html) | Thử khi lỗi gõ là nguyên nhân thường gặp của truy vấn rỗng. Với bệnh cảnh dài, thử `ignoreLocation: true` vì vị trí ảnh hưởng điểm mặc định. Tách gợi ý gần đúng khỏi kết quả chính xác. |
| [PostgreSQL qua Supabase](https://supabase.com/docs/guides/database/full-text-search) | Cân nhắc khi cần tìm cả bộ chưa tải. Thử lập chỉ mục theo từng câu và kiểm tra phân quyền trước khi trả kết quả. [pg_trgm](https://www.postgresql.org/docs/current/pgtrgm.html) bỏ qua ký tự ngoài chữ và số khi tạo trigram, nên cần đối chiếu lại ký hiệu gốc. |
| [Algolia](https://www.algolia.com/doc/guides/security/api-keys) | Khóa tìm kiếm có thể giới hạn phạm vi. Cần thêm quy trình đồng bộ, thu hồi quyền và xóa bản sao ngoài hệ thống. Không chọn cho nhu cầu chỉ tìm ngoại tuyến. |

## Kiểm chứng trước khi quyết định

Dùng dữ liệu giả theo [hướng dẫn kiểm thử](TESTING.md). Đây là kế hoạch đo, chưa có kết quả thực nghiệm.

1. Tạo bộ truy vấn có đáp án chuẩn gồm chữ có dấu, không dấu, Unicode tổ hợp, cụm từ, E/F, ký hiệu, số thập phân và từ ở cuối bệnh cảnh dài. Đo tỷ lệ truy vấn có câu đích trong năm kết quả đầu.
2. Đặt từ khóa duy nhất trong bài làm riêng. Khi tìm, kiểm tra cả số đếm, thứ tự, đoạn trích và gợi ý. Thử lại sau khi đổi tài khoản, thêm câu vào đề đã hoàn thành, xóa câu và nhận phản hồi muộn.
3. Trên cùng thiết bị và dữ liệu, so sánh thời gian chuẩn bị, bộ nhớ và độ trễ p95 từ lúc gõ tới khi kết quả hiển thị. Kiểm tra ngoại tuyến sau khi tải dữ liệu. Xác nhận thao tác gõ không phát sinh yêu cầu mạng và xem trước không ghi bài làm.
