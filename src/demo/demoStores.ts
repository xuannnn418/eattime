import type { DemoStoreRecord } from "./demoTypes.ts";

/**
 * 獨立虛擬模擬店家清單（共 10 家，全部虛構）。
 *
 * 【嚴格聲明】
 * - 所有店名、類型與虛構區域皆為競賽展示用模擬資料，非真實存在之店家。
 * - 不含任何真實門牌地址、電話或營業時間。
 * - 永遠不會匯入 VERIFIED_STORES 或 VERIFIED_MEAL_CATALOG。
 */
export const DEMO_STORES: readonly DemoStoreRecord[] = [
  {
    id: "demo-store-01",
    name: "【DEMO 模擬】青嶼便當工坊",
    category: "【DEMO 模擬】便當簡餐",
    virtualAreaNote: "虛擬示範區域 A（非真實地址）",
    isDemo: true,
    dataOrigin: "DEMO_SIMULATION",
    simulationNote: "競賽展示用虛構便當店家，供測試飯類推薦、肉類忌口與預算篩選。",
  },
  {
    id: "demo-store-02",
    name: "【DEMO 模擬】松風麵食館",
    category: "【DEMO 模擬】家常麵食",
    virtualAreaNote: "虛擬示範區域 B（非真實地址）",
    isDemo: true,
    dataOrigin: "DEMO_SIMULATION",
    simulationNote: "競賽展示用虛構麵食店家，供測試麵類偏好、不吃飯條件與湯底成分確認。",
  },
  {
    id: "demo-store-03",
    name: "【DEMO 模擬】稻光丼飯屋",
    category: "【DEMO 模擬】日式蓋飯丼飯",
    virtualAreaNote: "虛擬示範區域 C（非真實地址）",
    isDemo: true,
    dataOrigin: "DEMO_SIMULATION",
    simulationNote: "競賽展示用虛構丼飯店家，供測試飯類推薦、辣味與空堂時間條件。",
  },
  {
    id: "demo-store-04",
    name: "【DEMO 模擬】綠芽蔬食坊",
    category: "【DEMO 模擬】健康蔬食",
    virtualAreaNote: "虛擬示範區域 D（非真實地址）",
    isDemo: true,
    dataOrigin: "DEMO_SIMULATION",
    simulationNote: "競賽展示用虛構蔬食店家，供測試素食條件與完全無肉類設定。",
  },
  {
    id: "demo-store-05",
    name: "【DEMO 模擬】晨露輕食碗",
    category: "【DEMO 模擬】輕食沙拉",
    virtualAreaNote: "虛擬示範區域 E（非真實地址）",
    isDemo: true,
    dataOrigin: "DEMO_SIMULATION",
    simulationNote: "競賽展示用虛構輕食店家，供測試非飯非麵、低等待時間與高單價預算排除。",
  },
  {
    id: "demo-store-06",
    name: "【DEMO 模擬】雲煙湯品小鋪",
    category: "【DEMO 模擬】湯品小吃",
    virtualAreaNote: "虛擬示範區域 F（非真實地址）",
    isDemo: true,
    dataOrigin: "DEMO_SIMULATION",
    simulationNote: "競賽展示用虛構湯品小吃店，供測試組合計價、明確免費與未知價格攔截。",
  },
  {
    id: "demo-store-07",
    name: "【DEMO 模擬】赤椒風味麵館",
    category: "【DEMO 模擬】辣味麵食",
    virtualAreaNote: "虛擬示範區域 G（非真實地址）",
    isDemo: true,
    dataOrigin: "DEMO_SIMULATION",
    simulationNote: "競賽展示用虛構辣味麵館，供測試不吃辣忌口與隱藏調味料未確認攔截。",
  },
  {
    id: "demo-store-08",
    name: "【DEMO 模擬】牧原牛羊小館",
    category: "【DEMO 模擬】牛羊料理",
    virtualAreaNote: "虛擬示範區域 H（非真實地址）",
    isDemo: true,
    dataOrigin: "DEMO_SIMULATION",
    simulationNote: "競賽展示用虛構牛羊料理店，供測試豬、牛、羊三種忌口各自獨立判斷。",
  },
  {
    id: "demo-store-09",
    name: "【DEMO 模擬】竹籃點心蒸籠鋪",
    category: "【DEMO 模擬】點心蒸物",
    virtualAreaNote: "虛擬示範區域 I（非真實地址）",
    isDemo: true,
    dataOrigin: "DEMO_SIMULATION",
    simulationNote: "競賽展示用虛構點心鋪，供測試快速取餐、製作時間未知與低預算情境。",
  },
  {
    id: "demo-store-10",
    name: "【DEMO 模擬】晴窗家常小廚",
    category: "【DEMO 模擬】家常小菜",
    virtualAreaNote: "虛擬示範區域 J（非真實地址）",
    isDemo: true,
    dataOrigin: "DEMO_SIMULATION",
    simulationNote: "競賽展示用虛構家常小廚，供測試未確認成分、價格未知與等待時間未知攔截。",
  },
];
