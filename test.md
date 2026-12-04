Dựa trên các thay đổi được xác nhận trong những lượt gần nhất của cuộc trò chuyện, **phần refresh token đã chuyển từ “chỉ lưu token” sang “tự đổi token và retry request”**.

Tôi không có lịch sử thời gian đủ chính xác để xác nhận mọi thay đổi đều nằm đúng trong 2 giờ. Báo cáo dưới đây mô tả **đợt thay đổi gần nhất đã đọc và kiểm thử**.

**1. Automatic refresh đã được implement**

**Trước đây:**

```text
Request → access token không hợp lệ → báo lỗi
```

**Hiện tại:**

```text
Request → HTTP 401
    ↓
Gửi refresh token đến backend
    ↓
Nhận access_token + refresh_token mới
    ↓
Lưu cặp mới
    ↓
Gửi lại request ban đầu
```

Code nằm trong `src/backend/api/client.ts`, chủ yếu ở:

```ts
refreshSession()
request()
```

Chỉ request có:

```ts
authenticated: true
```

mới kích hoạt refresh. Đăng nhập sai mật khẩu không chạy renewal.

---

**2. Đã kết nối hai endpoint đúng contract**

Trong `src/backend/api/auth.ts`:

| Chức năng | Endpoint | Header |
|---|---|---|
| Kiểm tra phiên | `GET /auth/sign-in-via-token` | Bearer access token |
| Đổi cặp token | `GET /auth/refresh-token` | Bearer refresh token |

Không gửi body cho hai request này.

Các endpoint refresh cũ chưa rõ contract đã được thay bằng flow mới.

---

**3. Đã lưu token rotation đúng thứ tự**

Trong `src/backend/auth.store.ts`, thêm:

```ts
storeRefreshedTokens()
```

Hàm này:

1. Kiểm tra refresh token hiện tại có khớp token đã dùng để renew không.
2. Giữ nguyên user hiện tại.
3. Lưu cả hai token mới vào SecureStore.
4. Sau khi lưu thành công mới cập nhật memory.
5. Thông báo UI cập nhật.

**Điểm thay đổi quan trọng:** request không retry bằng token mới trước khi cặp token được lưu thành công.

---

**4. Đã retry request ban đầu, giới hạn ba lần**

`request()` hiện giữ lại method, JSON body và options của request.

Ví dụ:

```text
POST tạo/cập nhật dữ liệu → 401
GET refresh-token → thành công
POST cùng dữ liệu, access token mới → thành công
```

Giới hạn:

```text
1 lần gửi ban đầu
+ tối đa 3 lần retry
= tối đa 4 lần gửi request nghiệp vụ
```

Nếu vẫn bị từ chối, trả:

```ts
AUTH_RETRY_LIMIT
```

Không chạy vô hạn và không tự kết luận refresh token đã bị thu hồi.

---

**5. Đã xử lý nhiều request cùng hết hạn**

Client thêm:

```ts
refresh_promise
```

Ví dụ ba request cùng nhận `401`:

```text
Request A ─┐
Request B ─┼── chờ cùng một refresh operation
Request C ─┘
                ↓
          Lưu token mới
                ↓
          Cả ba retry
```

Ngoài ra, nếu một response `401` đến muộn sau khi token đã được request khác đổi, client tránh refresh thêm không cần thiết.

**Đã kiểm thử:** ba request concurrent chỉ tạo một refresh operation.

---

**6. Đã thêm phục hồi khi SecureStore ghi thất bại**

Client thêm:

```ts
pending_tokens
```

Tình huống được xử lý:

```text
Backend đã rotate token
    ↓
SecureStore ghi thất bại
    ↓
Giữ cặp mới trong memory
    ↓
Lần tiếp theo thử lưu lại cặp đó
```

Điều này tránh gửi lại refresh token cũ có thể đã bị backend thay thế.

**Giới hạn:** nếu đóng app trước khi lưu thành công, cặp token đang giữ trong memory sẽ mất.

---

**7. Startup giờ xác thực với backend** -- caans
Trong `src/backend/AuthProvider.tsx`:

**Trước đây:**

```text
Có token trong SecureStore → mở account screen
```

**Hiện tại:**

```text
Load token từ SecureStore
    ↓
Backend kiểm tra access token
    ├── Hợp lệ → mở account screen
    ├── 401 → refresh → kiểm tra lại
    └── Không thể xác thực → hiện lỗi và Retry
```

Provider còn kiểm tra:

- Response phải có `user_id` hợp lệ.
- Nếu đã lưu user, ID phải khớp với ID backend trả về.

Do đó, credentials được lưu không còn tự động đủ điều kiện mở account UI lúc startup.

---

**8. UI đã được cập nhật**

Trong `src/app/index.tsx` và `AuthProvider.tsx`:

| Thay đổi | Mục đích |
|---|---|
| “Checking session…” | Cho biết startup đang xác thực |
| “Renewing session…” | Cho biết refresh đang chạy |
| `session_message` | Hiển thị kết quả hoặc lỗi renewal |
| Khóa logout trong lúc refresh | Giảm thao tác chồng chéo |
| Startup Retry | Thử xác thực lại sau lỗi |
| “Clear local session and sign in” | Cho người dùng chủ động xóa credentials |

Logout hiện phân biệt:

```text
REFRESH_REJECTED
NO_REFRESH_TOKEN
AUTH_RETRY_LIMIT
Storage error
Network/server error
```

Nó không còn xóa phiên chỉ vì nhận bất kỳ lỗi `401` nào.

---

**9. Đã bỏ `session_version` theo yêu cầu**

Không có bộ đếm `session_version` trong implementation hiện tại.

Thay vào đó sử dụng:

- Một refresh Promise chung.
- Queue ghi/xóa storage đang có.
- So sánh refresh token nguồn trước khi lưu rotation.
- Khóa logout trên UI trong lúc refresh.

Tuy nhiên, các biện pháp này chưa bảo vệ đầy đủ trường hợp **request cũ của tài khoản A bị retry sau khi tài khoản B đăng nhập**. Tính năng đó được để lại cho sau.

**File `remind-for-later.md` và phần note offline dài vẫn chưa thấy trong project.**

---

**10. Kết quả chạy kiểm tra gần nhất**

| Kiểm tra | Kết quả |
|---|---|
| TypeScript | ✅ Pass |
| Existing tests | ⚠️ 31 pass, 3 fail |
| Kiểm tra bổ sung refresh/startup trong memory | ✅ 16/16 pass |
| ESLint | Chưa cấu hình |
| Backend thật và SecureStore trên điện thoại | Chưa kiểm thử trong đợt này |

Ba test cũ bị fail do vẫn giả định UI startup và hành vi restore cũ. Những kiểm tra bổ sung đã xác nhận rotation, concurrency, retry limit, offline handling và server validation bằng mock.

**Phân biệt công việc trong chat:** tôi đã cung cấp code hướng dẫn, đọc lại code bạn áp dụng và chạy kiểm tra. Trong đợt kiểm tra gần nhất, tôi không sửa source file. Các phần trên là những thay đổi hiện đã tồn tại trong project, không phải tất cả đều được tôi trực tiếp ghi vào thư mục.
