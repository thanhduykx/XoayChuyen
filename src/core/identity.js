// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import { createRng, normalizeDomain } from './prng.js';

const LAST_NAMES = [
  'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan',
  'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'
];

const MALE_MIDDLE_NAMES = [
  'Văn', 'Minh', 'Hoàng', 'Đức', 'Quốc', 'Thanh', 'Hữu', 'Gia', 'Tuấn', 'Anh'
];

const FEMALE_MIDDLE_NAMES = [
  'Thị', 'Ngọc', 'Thanh', 'Minh', 'Thu', 'Khánh', 'Phương', 'Bảo', 'Thảo', 'Lan'
];

const MALE_FIRST_NAMES = [
  'An', 'Bảo', 'Cường', 'Dũng', 'Duy', 'Hải', 'Hiếu', 'Huy', 'Khang',
  'Khoa', 'Khôi', 'Kiên', 'Long', 'Minh', 'Nam', 'Nghĩa', 'Nhật', 'Phong',
  'Phúc', 'Quân', 'Quang', 'Sơn', 'Tài', 'Thắng', 'Thành', 'Thịnh', 'Trung',
  'Tuấn', 'Tùng', 'Việt', 'Vinh'
];

const FEMALE_FIRST_NAMES = [
  'An', 'Anh', 'Châu', 'Chi', 'Diệp', 'Dung', 'Giang', 'Hà', 'Hân', 'Hạnh',
  'Hoa', 'Hương', 'Khánh', 'Lan', 'Linh', 'Ly', 'Mai', 'My', 'Ngân', 'Ngọc',
  'Nhi', 'Nhung', 'Oanh', 'Phương', 'Quỳnh', 'Tâm', 'Thảo', 'Thu', 'Thủy',
  'Trang', 'Trâm', 'Trinh', 'Uyên', 'Vân', 'Vy', 'Yến'
];

const CITIES = [
  {
    city: 'Đà Nẵng',
    postalCode: '550000',
    districts: ['Hải Châu', 'Thanh Khê', 'Sơn Trà', 'Ngũ Hành Sơn', 'Liên Chiểu', 'Cẩm Lệ'],
    streets: ['Nguyễn Văn Linh', 'Lê Duẩn', 'Trần Phú', 'Bạch Đằng', 'Võ Nguyên Giáp', 'Hùng Vương', 'Điện Biên Phủ']
  },
  {
    city: 'Hà Nội',
    postalCode: '100000',
    districts: ['Ba Đình', 'Hoàn Kiếm', 'Cầu Giấy', 'Đống Đa', 'Hai Bà Trưng', 'Tây Hồ', 'Thanh Xuân'],
    streets: ['Kim Mã', 'Trần Duy Hưng', 'Láng Hạ', 'Phố Huế', 'Nguyễn Trãi', 'Xuân Thủy', 'Hoàng Quốc Việt']
  },
  {
    city: 'TP. Hồ Chí Minh',
    postalCode: '700000',
    districts: ['Quận 1', 'Quận 3', 'Quận 7', 'Bình Thạnh', 'Phú Nhuận', 'Tân Bình', 'TP. Thủ Đức'],
    streets: ['Nguyễn Huệ', 'Lê Lợi', 'Hai Bà Trưng', 'Nguyễn Thị Minh Khai', 'Võ Văn Tần', 'Phan Xích Long', 'Nguyễn Văn Trỗi']
  },
  {
    city: 'Cần Thơ',
    postalCode: '900000',
    districts: ['Ninh Kiều', 'Bình Thủy', 'Cái Răng', 'Ô Môn'],
    streets: ['30 Tháng 4', '3 Tháng 2', 'Hòa Bình', 'Nguyễn Văn Cừ', 'Mậu Thân']
  },
  {
    city: 'Hải Phòng',
    postalCode: '180000',
    districts: ['Hồng Bàng', 'Ngô Quyền', 'Lê Chân', 'Hải An'],
    streets: ['Lạch Tray', 'Trần Phú', 'Điện Biên Phủ', 'Cầu Đất', 'Tô Hiệu']
  },
  {
    city: 'Huế',
    postalCode: '530000',
    districts: ['Thuận Hóa', 'Phú Xuân'],
    streets: ['Lê Lợi', 'Hùng Vương', 'Nguyễn Huệ', 'Đống Đa', 'Bà Triệu']
  },
  {
    city: 'Nha Trang',
    postalCode: '650000',
    districts: ['Lộc Thọ', 'Phước Hải', 'Vĩnh Hải', 'Vĩnh Nguyên'],
    streets: ['Trần Phú', 'Nguyễn Thị Minh Khai', 'Lê Thánh Tôn', 'Thái Nguyên', 'Quang Trung']
  },
  {
    city: 'Đà Lạt',
    postalCode: '670000',
    districts: ['Phường 1', 'Phường 2', 'Phường 4', 'Phường 8'],
    streets: ['Nguyễn Văn Cừ', 'Phan Đình Phùng', 'Bùi Thị Xuân', 'Trần Phú', 'Hai Bà Trưng']
  }
];

const PHONE_PREFIXES = [
  '090', '091', '093', '094', '096', '097', '098',
  '032', '033', '034', '035', '036', '037', '038', '039',
  '070', '076', '077', '078', '079',
  '081', '082', '083', '084', '085', '086', '088', '089'
];

const OCCUPATIONS = [
  'Kỹ sư phần mềm', 'Thiết kế đồ họa', 'Chuyên viên Marketing', 'Kế toán viên',
  'Nhân viên kinh doanh', 'Giáo viên', 'Quản lý dự án', 'Kiến trúc sư',
  'Biên tập viên', 'Chuyên viên phân tích dữ liệu', 'Dược sĩ', 'Sinh viên'
];

const COMPANIES = [
  'Công ty TNHH Công nghệ Sông Hàn', 'VietTech Solutions', 'Sáng Tạo Số Media',
  'Thương Mại Phương Nam', 'Tư vấn Đầu tư An Phát', 'Studio Kiến Trúc Xanh',
  'Dịch vụ Logistics Biển Đông', 'Công ty Cổ phần Mây Việt'
];

/**
 * Removes Vietnamese diacritics and converts đ/Đ to d/D.
 * @param {string} str
 * @returns {string}
 */
export function stripVietnameseAccents(str) {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

/**
 * Generates a realistic, deterministic persona for a given site and rotation epoch.
 * @param {string} site - Domain or URL
 * @param {number|string} [epoch=0] - Rotation epoch or custom seed
 * @param {{ referenceYear?: number, preferredGender?: 'male'|'female' }} [options]
 * @returns {object}
 */
export function generatePersona(site, epoch = 0, options = {}) {
  const domain = normalizeDomain(site) || 'default.local';
  const seed = `identity:${domain}:epoch:${epoch}`;
  const rng = createRng(seed);

  const gender = options.preferredGender === 'male' || options.preferredGender === 'female'
    ? options.preferredGender
    : (rng.next() < 0.5 ? 'male' : 'female');

  const lastName = rng.pick(LAST_NAMES);
  const middleName = gender === 'male'
    ? rng.pick(MALE_MIDDLE_NAMES)
    : rng.pick(FEMALE_MIDDLE_NAMES);
  const firstName = gender === 'male'
    ? rng.pick(MALE_FIRST_NAMES)
    : rng.pick(FEMALE_FIRST_NAMES);
  const fullName = `${lastName} ${middleName} ${firstName}`;

  const referenceYear = options.referenceYear ?? 2026;
  const age = rng.int(20, 48);
  const birthYear = referenceYear - age;
  const birthMonth = rng.int(1, 12);
  const maxDay = birthMonth === 2 ? 28 : ([4, 6, 9, 11].includes(birthMonth) ? 30 : 31);
  const birthDay = rng.int(1, maxDay);
  const pad2 = (n) => String(n).padStart(2, '0');
  const birthDate = `${birthYear}-${pad2(birthMonth)}-${pad2(birthDay)}`;

  const cityInfo = rng.pick(CITIES);
  const district = rng.pick(cityInfo.districts);
  const street = rng.pick(cityInfo.streets);
  const houseNumber = rng.int(12, 480);
  const address = `${houseNumber} ${street}, ${district}, ${cityInfo.city}`;

  const phonePrefix = rng.pick(PHONE_PREFIXES);
  let phoneRest = '';
  for (let i = 0; i < 7; i++) {
    phoneRest += String(rng.int(0, 9));
  }
  const phone = `${phonePrefix}${phoneRest}`;

  const cleanFirst = stripVietnameseAccents(firstName).toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanLast = stripVietnameseAccents(lastName).toLowerCase().replace(/[^a-z0-9]/g, '');
  const username = `${cleanFirst}.${cleanLast}${rng.int(10, 999)}`;

  const occupation = rng.pick(OCCUPATIONS);
  const company = rng.pick(COMPANIES);

  return {
    id: `${domain}#${epoch}`,
    site: domain,
    epoch: Number(epoch) || 0,
    fullName,
    lastName,
    middleName,
    firstName,
    gender,
    genderLabel: gender === 'male' ? 'Nam' : 'Nữ',
    age,
    birthDate,
    birthYear,
    birthMonth,
    birthDay,
    phone,
    username,
    address,
    street: `${houseNumber} ${street}`,
    district,
    city: cityInfo.city,
    postalCode: cityInfo.postalCode,
    country: 'Việt Nam',
    occupation,
    company,
    bio: `${occupation} tại ${cityInfo.city}`
  };
}
