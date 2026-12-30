# Hán Ca

Trang học tiếng Quan Thoại qua từng câu hát, với giao diện tiếng Việt.

## Chạy trên máy

Cần Node.js 22.13 trở lên và npm.

```sh
npm ci
npm run dev
```

Mở [localhost:4173](http://localhost:4173). Bài mẫu **Ánh trăng bên sông** có sẵn. Cậu có thể nhập bài mới mà không cần tài khoản hoặc API key.

```sh
npm test
npm run build
npm start
```

## Triển khai trên VPS

Production chạy qua PM2 bằng `ecosystem.config.cjs`. Ứng dụng lắng nghe cổng nội bộ 4176, còn proxy của GeoData phục vụ HTTPS tại [hanca.thichtuhoc.com](https://hanca.thichtuhoc.com). Các bài đã đồng bộ từ tên miền cũ có thể mở lại bằng cùng tài khoản.

```sh
npm ci
npm test
npm run build
pm2 startOrRestart ecosystem.config.cjs
pm2 save
```

Khi bật Google OAuth trên VPS, đăng ký redirect URI `https://hanca.thichtuhoc.com/api/youtube/callback`.

## Cách học

- Dán lời tiếng Trung, mỗi câu một dòng, hoặc mở tệp TXT, SRT, VTT hay LRC mã hóa UTF-8. Trang tách câu, hiển thị Hán tự và phiên âm pinyin. Dùng nút điều hướng hoặc phím ← / → để đổi câu.
- Bấm một từ để xem cách đọc, nghĩa tiếng Việt nếu có, các mục từ CC-CEDICT tiếng Anh và thứ tự nét. **Tập viết** kiểm tra theo từng nét. Tính năng đọc to dùng giọng Quan Thoại sẵn có trên thiết bị.
- Mở **Từ điển** trong thanh điều hướng để tra Hán tự giản thể hoặc phồn thể, pinyin có dấu hoặc số thanh, và nghĩa Việt hoặc Anh. Có thể lọc theo từng cấp của HSK 3.0 hoặc HSK 2.0, sắp xếp theo HSK, pinyin hoặc số ký tự. Trong hai cách sắp xếp theo HSK, mục từ chưa có trong chuẩn đã chọn nằm ở cuối. Tra từ không cần đăng nhập.
- Ẩn pinyin hoặc bản dịch để tự kiểm tra. Trong **Ôn tập**, lật thẻ từ đã lưu hoặc câu đã học để xem đáp án. Những thẻ được đánh dấu **Cần ôn lại** vẫn xuất hiện ở lượt sau. Có thể xuất sổ từ ra CSV.
- Nhập SRT/VTT cùng tệp âm thanh của cậu hoặc gắn một video YouTube để phát lại đoạn tương ứng với mốc của câu hát. Độ chính xác của đoạn YouTube phụ thuộc vào trình phát nhúng. Video phải cho phép phát nhúng.
- Khách có thể nhập bài và học ngay. **Từ đã lưu** và **Ôn tập** cần tài khoản. Khi đăng nhập, bài học dạng văn bản, tiến độ, kết quả phân tích và sổ từ được đồng bộ lên VPS. Có thể chọn chép dữ liệu khách đang có khi đăng nhập. Tệp âm thanh vẫn lưu ở nơi nhập tệp qua IndexedDB. Giới hạn mỗi bài là 400 câu và mỗi tệp âm thanh là 24 MB.
- Trong **Thư viện bài hát**, mục **Bài của cậu** cho phép sửa, xóa hoặc chọn quyền xem. Bài nhập khi chưa đăng nhập nằm trong trình duyệt và có nút **Đăng nhập để lưu**. Bài trong tài khoản mặc định riêng tư. Đăng công khai cần xác nhận có quyền chia sẻ. Thư viện chung chỉ hiển thị tên bài, lời, mốc thời gian và liên kết YouTube nếu có. Tiến độ, bản dịch của người học và tệp âm thanh tải lên thuộc về phần cá nhân.
- Mục **Quản trị** (`/#quan-tri`) cho phép admin tìm bài đã đăng theo tên, người đăng hoặc mã bài, lọc trạng thái và xem lịch sử gỡ, khôi phục. Khi gỡ, bản đã đăng được lưu riêng khỏi thư viện chung để có thể khôi phục. Nếu chủ bài rút hoặc xóa bài, admin không thể khôi phục bản đó. Lịch sử ghi tài khoản thực hiện, thời gian và lý do nếu có. Để cấp quyền, đặt `MSL_ADMIN_ACCOUNT_IDS` thành danh sách ID tài khoản SQLite tin cậy, phân cách bằng dấu phẩy, rồi khởi động lại máy chủ.
- **Nhận dạng bằng micro** có thể dùng ngay trong **Nhập bài hát**. Trên VPS, trình duyệt thu âm và gửi đoạn thu tới Whisper Tiny của Hán Ca. Cậu có thể sửa văn bản trước khi tạo bài.
- **Luyện nói** ở câu hát hoặc biểu tượng micro bên cạnh pinyin của từ cho phép nghe mẫu và tự đọc. Điểm so sánh âm tiết của văn bản nhận dạng với mẫu. Vì nguồn là văn bản nhận dạng, điểm không đo trực tiếp cao độ hoặc từng thanh điệu.

Tài khoản dùng tên đăng nhập và mật khẩu. Phiên đăng nhập sản xuất dùng cookie HTTPS. SQLite lưu trong `C:/ProgramData/MusicStudyLanguage/accounts.sqlite` trên VPS và `.local/accounts.sqlite` khi phát triển. Có thể đổi vị trí qua `MSL_DATABASE_PATH`. Khi triển khai trên tên miền khác, đặt `MSL_PUBLIC_ORIGIN` thành địa chỉ HTTPS của trang.

## Tùy chọn dịch, phân tích và nhận dạng lời

### Whisper Tiny chạy trên VPS

Whisper Tiny đa ngôn ngữ dùng `faster-whisper` trên CPU INT8 với tối đa hai luồng suy luận và một phiên xử lý cùng lúc. Mô hình nhận dạng tệp (24 MB, 6 phút), ghi lời qua micro (khoảng 40 giây) và luyện phát âm (khoảng 15 giây). Tệp nhận dạng có thể tạo VTT để nghe lại từng đoạn. Âm thanh nhận dạng được giữ trong bộ nhớ cho tới khi xử lý xong.

Để bật trên máy khác, cài `requirements-speech.txt` trong môi trường Python riêng, tải mô hình `tiny` bằng `faster_whisper.utils.download_model`, rồi đặt `MSL_SPEECH_PYTHON` thành đường dẫn Python và `MSL_SPEECH_MODEL` thành thư mục chứa mô hình. Trình xử lý chỉ nạp trọng số đã tải. Khi chưa cấu hình mô hình, Hán Ca có thể dùng API nhận dạng của trình duyệt hoặc OpenAI cho tệp nếu tính năng đó đã được bật.

### OpenAI API

Sao chép `.env.example` thành `.env`, đặt `OPENAI_API_KEY` rồi khởi động lại máy chủ.

- **Dịch và phân tích chi tiết** gửi câu đang học để dịch tiếng Việt và giải thích ngữ pháp, từ loại và nghĩa trong ngữ cảnh. Khi chưa cấu hình, bài mẫu vẫn có bản dịch và giải thích biên soạn sẵn, còn bài nhập có các gợi ý mẫu câu và từ điển tiếng Anh.
- **Nhận dạng lời tự động** gửi tệp âm thanh cậu chọn tới OpenAI sau khi cậu xác nhận. Cậu có thể sửa phần lời thu được trước khi tạo bài. Bản nhận dạng là văn bản, còn SRT/VTT cung cấp mốc để phát theo câu.
- Máy chủ mặc định chỉ lắng nghe cục bộ. Nếu mở máy chủ có API key ra Internet, hãy đặt sau cổng xác thực để quản lý người dùng và chi phí.

[OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) · [OpenAI Speech-to-Text](https://developers.openai.com/api/docs/guides/speech-to-text)

### Giải nghĩa câu

Trong màn hình học, **Giải nghĩa câu** nằm sau **Giải nghĩa từ** và trước **Cấu trúc câu**. Bài mẫu có chú giải sẵn. Với bài tự nhập, bấm **Dịch câu này** để gửi riêng câu đang học đến MyMemory. Hán Ca thử Trung → Việt, sau đó Trung → Anh → Việt nếu cần. Nếu cả hai cách đều chưa trả được bản dịch, máy chủ dùng OPUS-MT Trung → Việt. Nguồn được ghi cạnh nghĩa câu và trên thẻ ôn tập. MyMemory có giới hạn sử dụng hàng ngày. [MyMemory API](https://mymemory.translated.net/doc/spec.php) · [Giới hạn sử dụng](https://mymemory.translated.net/doc/usagelimits.php)

Để bật model dự phòng trên máy khác, cài `ctranslate2==4.9.5` và `sentencepiece==0.2.1` trong một môi trường Python riêng. Tải và giải nén gói Marian OPUS-MT Trung → Việt. Chạy `ct2-marian-converter --model_path <tệp-npz> --vocab_paths <tệp-vocab-yml> --output_dir <thư-mục-model> --quantization int8`, rồi chép `source.spm` và `target.spm` vào thư mục model. Đặt `MSL_TRANSLATION_PYTHON` thành đường dẫn Python và `MSL_TRANSLATION_MODEL` thành đường dẫn thư mục model. Model chạy một luồng CPU mỗi lần dịch. [OPUS-MT Trung → Việt](https://huggingface.co/Helsinki-NLP/opus-mt-zh-vi) · [Gói Marian](https://object.pouta.csc.fi/Tatoeba-MT-models/zho-vie/opus-2020-06-17.zip)

## Nhập phụ đề từ YouTube

1. Bật **YouTube Data API v3** trong Google Cloud, rồi tạo OAuth client loại **Web application**.
2. Thêm `http://localhost:4173/api/youtube/callback` vào danh sách redirect URI. Nếu dùng cổng hoặc host khác, đặt `GOOGLE_REDIRECT_URI` khớp với địa chỉ đang mở trang. Thêm tài khoản Google vào danh sách người dùng thử nếu ứng dụng OAuth đang ở chế độ thử nghiệm.
3. Điền `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` trong `.env` rồi khởi động lại.
4. Chọn **Nhập bài hát → Link YouTube**, dán link rồi kết nối bằng tài khoản có quyền chỉnh sửa phụ đề của video. Trang tìm bản phụ đề tiếng Trung có sẵn.

Nếu không dùng tính năng lấy tự động, dán link rồi bấm **Mở video để xem bản chép lời**. Trong mô tả YouTube, chọn **Hiện bản chép lời** nếu có, chọn phụ đề tiếng Trung rồi dán vào Hán Ca. Giữ mốc thời gian để phát theo đoạn. Cậu cũng có thể dán lời có sẵn, tự thêm mốc theo kiểu `0:15 Câu hát`, hoặc nhập tệp phụ đề. Với nội dung chỉ có mốc bắt đầu, Hán Ca lấy mốc kế tiếp làm điểm dừng và dùng 5 giây cho dòng cuối.

[YouTube Help · xem bản chép lời](https://support.google.com/youtube/answer/15930243) · [YouTube Data API · tải phụ đề](https://developers.google.com/youtube/v3/docs/captions/download) · [Google OAuth cho ứng dụng web](https://developers.google.com/identity/protocols/oauth2/web-server)

## Nguồn dữ liệu

- `data/hsk-levels.json` là bản rút gọn giữ Hán tự giản thể, cấp từ vựng và nhãn từ loại trong `official_definitions` từ [HSK Vocabulary Dataset của Chinese Typing Practice](https://chinese-typing-practice.com/data/), theo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Dữ liệu lấy từ [snapshot c24f2d3](https://github.com/marpalo/hsk-vocabulary-dataset/tree/c24f2d32b6d03a39423eae871d3197df0df1edc8). Mỗi mục có cấp HSK 3.0 (đề cương 2025), HSK 2.0, rồi các chỉ số nhãn từ loại. Giá trị cấp `0` biểu thị mục vắng trong danh sách và `7` trong HSK 3.0 là nhóm chung 7–9. Hán Ca tra theo cả từ, có chuyển phồn thể khi cần. Từ loại trong câu xuất phát từ chú giải theo ngữ cảnh, còn các nhãn từ điển cho biết cách dùng thường gặp. Sổ từ lọc theo HSK 3.0 và CSV giữ từ loại cùng cấp của cả hai chuẩn.

- `data/cedict.txt.gz` là bản tải CC-CEDICT chưa sửa đổi, được phân phối theo giấy phép [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). [Dự án CC-CEDICT](https://cc-cedict.org/wiki/) · [Bản tải MDBG](https://www.mdbg.net/chinese/dictionary?page=cc-cedict)
- Nghĩa tiếng Việt ưu tiên chú giải do Hán Ca biên soạn, sau đó đến CVDICT với nhãn **dịch qua tiếng Anh trung gian**. Khi hai nguồn này chưa có mục phù hợp, Hán Ca dùng nghĩa tiếng Việt từ Wiktionary. Nghĩa tiếng Anh từ CC-CEDICT vẫn xem được. Khi thiếu mục cho cả cụm, phần tra từng thành tố dùng cùng thứ tự ưu tiên.
- `data/viwiktionary-mandarin.jsonl.gz` giữ mục từ tiếng Trung và tiếng Quan Thoại có giải nghĩa tiếng Việt, các dạng chữ tương ứng và trích đoạn định nghĩa từ [Wiktionary tiếng Việt](https://vi.wiktionary.org/) qua [Kaikki/Wiktextract](https://kaikki.org/viwiktionary/rawdata.html), bản dump 2026-12-02. Dữ liệu được lọc và rút gọn theo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Mỗi định nghĩa trên web liên kết về mục từ và lịch sử đóng góp tương ứng.
- `data/cvdict.u8.gz` là bản nén không thay đổi nội dung của [CVDICT của Phong Phan](https://github.com/ph0ngp/CVDICT/tree/c379d909e308343a247e51619f7839a2060a271c), một bản chuyển dịch sang tiếng Việt từ phần nghĩa tiếng Anh của [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict). Dữ liệu giữ nguyên giấy phép [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- Dữ liệu thứ tự nét dùng gói [Hanzi Writer Data](https://github.com/chanind/hanzi-writer-data) từ [Make Me a Hanzi](https://github.com/skishore/makemeahanzi).
