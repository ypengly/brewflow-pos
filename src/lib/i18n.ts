export type Lang = 'en' | 'km';
const km: Record<string, string> = {
  dashboard: 'ផ្ទាំងគ្រប់គ្រង', pos: 'លក់', tables: 'តុ', kitchen: 'ផ្ទះបាយ', menu: 'ម៉ឺនុយ', inventory: 'ស្តុក', customers: 'អតិថិជន', orders: 'ការបញ្ជាទិញ', reports: 'របាយការណ៍', staff: 'បុគ្គលិក', settings: 'ការកំណត់',
  search: 'ស្វែងរក...', signout: 'ចាកចេញ', signin: 'ចូលប្រើ', email: 'អ៊ីមែល', password: 'ពាក្យសម្ងាត់', cart: 'កន្ត្រក', empty_cart: 'មិនទាន់មានទំនិញ', subtotal: 'សរុបរង', discount: 'បញ្ចុះតម្លៃ', tax: 'ពន្ធ', total: 'សរុប',
  pay: 'ទូទាត់', hold: 'រង់ចាំ', held: 'ការបញ្ជាទិញរង់ចាំ', cancel: 'បោះបង់', save: 'រក្សាទុក', add: 'បន្ថែម', close: 'បិទ', dine_in: 'ញ៉ាំនៅហាង', takeaway: 'ខ្ចប់', delivery: 'ដឹកជូន', customer: 'អតិថិជន', notes: 'កំណត់ចំណាំ',
  cash: 'សាច់ប្រាក់', card: 'កាត', bank: 'ផ្ទេរប្រាក់', store_credit: 'ឥណទានហាង', change: 'ប្រាក់អាប់', tendered: 'ទទួលបាន', receipt: 'បង្កាន់ដៃ', print: 'បោះពុម្ព', all: 'ទាំងអស់', new: 'ថ្មី', preparing: 'កំពុងរៀបចំ', ready: 'រួចរាល់', served: 'បានបម្រើ',
  add_to_cart: 'ដាក់ក្នុងកន្ត្រក', customize: 'កែសម្រួល', required: 'ត្រូវជ្រើស', quantity: 'ចំនួន', open_register: 'បើកសៀវភៅលក់', close_register: 'បិទសៀវភៅលក់', place_order: 'បញ្ជាទិញ', your_order: 'ការបញ្ជាទិញរបស់អ្នក', request_bill: 'ស្នើសុំវិក្កយបត្រ', call_staff: 'ហៅបុគ្គលិក',
  revenue: 'ចំណូល', net_sales: 'ការលក់សុទ្ធ', gross_profit: 'ប្រាក់ចំណេញដុល', net_profit: 'ប្រាក់ចំណេញសុទ្ធ', today: 'ថ្ងៃនេះ', low_stock: 'ស្តុកទាប', offline: 'ក្រៅបណ្តាញ', online: 'លើបណ្តាញ', pending_sync: 'រង់ចាំធ្វើសមកាលកម្ម',
};
export const t = (lang: Lang, key: string, en?: string) => (lang === 'km' ? km[key] : undefined) ?? en ?? key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
