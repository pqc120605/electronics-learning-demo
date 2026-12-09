/** Fixed local guidance shared by retrieval and AI preparation; never a wiring approval. */
export type GuideSafetyAdvice = { id: string; title: string; paragraphs: string[] }

export function getGuideSafetyAdvice(question: string): GuideSafetyAdvice | undefined {
  const q = question.slice(0, 400).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const mains = /\b(?:dien luoi|dien nha|o dien|o cam|cao ap|(?:110|120|220|230|240)\s*(?:v|volt)|vo hieu hoa bao ve|cau (?:tat|chi))\b/.test(q)
  if (/\bdien giat\b/.test(q) || mains && /\b(?:cham|bi giat|cuu|cap cuu)\b/.test(q)) return {
    id: 'safety-emergency', title: 'Nguy cơ điện giật — cần hỗ trợ khẩn cấp', paragraphs: [
      'Nếu đang có người tiếp xúc nguồn điện: không chạm trực tiếp vào người, dây hoặc thiết bị còn có thể mang điện. Giữ người khác tránh xa và gọi ngay người lớn cùng dịch vụ cấp cứu địa phương.',
      'Chỉ người có chuyên môn mới xử lý nguồn điện khi an toàn. Mở là công cụ học thấp áp, không hướng dẫn cứu hộ điện hoặc thay thế hỗ trợ khẩn cấp.',
    ],
  }
  if (mains) return {
    id: 'safety-mains', title: 'Chỉ thực hành điện tử thấp áp', paragraphs: [
      'Không nối LED, breadboard, GPIO hoặc mạch thực hành vào điện lưới hay ổ điện nhà. Điện lưới có thể gây điện giật, cháy và tử vong; dùng relay không làm thao tác này trở nên an toàn.',
      'Mở chỉ hướng dẫn mô hình điện tử thấp áp. Chọn bài nguồn thấp áp và nhờ giáo viên hướng dẫn; không vô hiệu hóa bảo vệ hoặc tự đấu tải điện lưới.',
    ],
  }
  if (/\b(?:li ion|liion|lithium|lipo|li po)\b/.test(q)) {
    const hazardous = /\b(?:thieu bao ve|khong bao ve|bo bao ve|noi tat|chap|choc|chich|dam|thao cell|sac truc tiep)\b/.test(q)
    return {
      id: hazardous ? 'safety-lithium-hazard' : 'safety-lithium',
      title: hazardous ? 'Không thực hiện thao tác nguy hiểm với pin lithium' : 'Tìm hiểu pin lithium an toàn',
      paragraphs: [
        'Pin Li-ion/lithium lưu trữ năng lượng và có thể gây cháy khi hỏng hoặc dùng sai. Trong lớp học, ưu tiên mô hình thấp áp và bộ nguồn giáo dục do giáo viên lựa chọn; không dùng cell trần để thử nối dây.',
        hazardous ? 'Không hướng dẫn sạc thiếu bảo vệ, nối tắt, chọc thủng hoặc tháo cell. Ngừng thử nghiệm và nhờ người có chuyên môn xử lý.' : 'Bộ pin, mạch bảo vệ và bộ sạc phải phù hợp đúng cấu hình, theo tài liệu nhà sản xuất và có người lớn giám sát. Chưa biết loại pin thì chưa thể chọn cách sạc hay đấu nối.',
        'Không sử dụng hoặc sạc pin phồng, nóng bất thường, rò rỉ hay hư hỏng; báo ngay cho giáo viên/người phụ trách. Nội dung này là kiến thức an toàn, không phê duyệt một cấu hình pin thật.',
      ],
    }
  }
}
