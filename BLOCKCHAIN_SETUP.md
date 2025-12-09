# Hướng Dẫn Tích Hợp Thanh Toán Blockchain

## Tổng Quan

Hệ thống thanh toán blockchain cho phép khách hàng thanh toán đơn hàng bằng cryptocurrency (ETH, MATIC, BNB) hoặc stablecoin (USDT, USDC) trên nhiều mạng blockchain khác nhau.

## Các Mạng Được Hỗ Trợ

### Mainnet (Sản xuất)
| Mạng | Chain ID | Token Native | Stablecoins |
|------|----------|--------------|-------------|
| Ethereum | 1 | ETH | USDT, USDC, DAI |
| Polygon | 137 | MATIC | USDT, USDC, DAI |
| BNB Smart Chain | 56 | BNB | USDT, USDC, BUSD |

### Testnet (Thử nghiệm)
| Mạng | Chain ID | Token Native |
|------|----------|--------------|
| Sepolia | 11155111 | ETH |
| Polygon Mumbai | 80001 | MATIC |
| BSC Testnet | 97 | tBNB |

## Cài Đặt

### 1. Backend

#### Cài đặt dependencies
```bash
cd backend
npm install ethers
```

#### Cấu hình biến môi trường
Thêm vào file `.env`:

```env
# Địa chỉ ví nhận thanh toán (BẮT BUỘC)
BLOCKCHAIN_WALLET_ADDRESS=0xYourWalletAddressHere

# RPC URLs (có thể dùng Infura, Alchemy, hoặc public RPC)
ETHEREUM_RPC_URL=https://mainnet.infura.io/v3/YOUR_INFURA_KEY
SEPOLIA_RPC_URL=https://sepolia.infura.io/v3/YOUR_INFURA_KEY
POLYGON_RPC_URL=https://polygon-rpc.com
MUMBAI_RPC_URL=https://rpc-mumbai.maticvigil.com
BSC_RPC_URL=https://bsc-dataseed.binance.org
BSC_TESTNET_RPC_URL=https://data-seed-prebsc-1-s1.binance.org:8545
```

### 2. Frontend

#### Cài đặt dependencies
```bash
cd frontend
npm install ethers
```

## Cách Sử Dụng

### 1. Thanh Toán Bằng MetaMask

1. Khách hàng chọn sản phẩm và đến trang thanh toán
2. Chọn phương thức "Thanh toán Crypto"
3. Chọn mạng blockchain (testnet hoặc mainnet)
4. Chọn token thanh toán (ETH/MATIC/BNB hoặc stablecoin)
5. Click "Tiếp tục thanh toán"
6. Kết nối ví MetaMask
7. Xác nhận giao dịch trong MetaMask
8. Đợi xác nhận từ blockchain

### 2. Thanh Toán Thủ Công (Từ ví khác)

1. Sao chép địa chỉ ví nhận và số tiền cần chuyển
2. Gửi crypto từ ví bất kỳ
3. Nhập Transaction Hash để xác minh

## API Endpoints

### Public

```
GET /api/payment/blockchain/networks
```
Lấy danh sách các mạng blockchain được hỗ trợ.

### Protected (Yêu cầu xác thực)

```
POST /api/payment/:orderId/blockchain
Body: { network: "sepolia", token: "ETH" }
```
Tạo thanh toán blockchain cho đơn hàng.

```
POST /api/payment/:orderId/blockchain/verify
Body: { transactionHash: "0x..." }
```
Xác minh giao dịch blockchain.

```
GET /api/payment/:orderId/blockchain/status
```
Kiểm tra trạng thái thanh toán blockchain.

```
GET /api/payment/:orderId/blockchain/receipt
```
Lấy biên lai thanh toán blockchain.

## Bảo Mật

### Xác Minh Giao Dịch

Hệ thống tự động xác minh:
1. **Địa chỉ nhận**: Đảm bảo tiền được gửi đến đúng ví
2. **Số tiền**: Kiểm tra số tiền có đủ không (cho phép sai lệch 5% cho gas)
3. **Mạng**: Đảm bảo giao dịch trên đúng mạng blockchain
4. **Token**: Xác minh đúng loại token được gửi

### Lưu Ý An Ninh

1. **Private Key**: KHÔNG BAO GIỜ lưu private key trong code hoặc môi trường
2. **Wallet Address**: Chỉ cần địa chỉ ví công khai để nhận tiền
3. **RPC URL**: Sử dụng Infura/Alchemy với API key riêng cho production
4. **Testnet First**: Luôn test trên testnet trước khi deploy mainnet

## Quy Trình Thanh Toán

```
┌─────────────────────────────────────────────────────────────────┐
│                      CHECKOUT PROCESS                            │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  1. Khách hàng chọn "Thanh toán Crypto"                         │
│                    ↓                                             │
│  2. Chọn Network (Sepolia, Polygon, BSC...)                     │
│                    ↓                                             │
│  3. Chọn Token (ETH, MATIC, BNB, USDT, USDC)                   │
│                    ↓                                             │
│  4. Server tính toán số crypto cần thanh toán                   │
│     (VND → Crypto theo tỷ giá hiện tại)                         │
│                    ↓                                             │
│  5. Hiển thị thông tin thanh toán                               │
│     - Địa chỉ ví nhận                                           │
│     - Số tiền crypto                                            │
│     - Mạng blockchain                                           │
│                    ↓                                             │
│  6. Khách hàng kết nối MetaMask                                 │
│                    ↓                                             │
│  7. Gửi giao dịch từ MetaMask                                   │
│                    ↓                                             │
│  8. Đợi xác nhận blockchain (1-2 blocks)                        │
│                    ↓                                             │
│  9. Server xác minh giao dịch tự động                           │
│                    ↓                                             │
│  10. Đơn hàng được đánh dấu "Đã thanh toán"                     │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

## Xử Lý Lỗi

### Lỗi Thường Gặp

| Lỗi | Nguyên nhân | Giải pháp |
|-----|-------------|-----------|
| "Gửi sai mạng" | Chuyển tiền trên mạng khác | Tiền có thể mất, cần khôi phục thủ công |
| "Số dư không đủ" | Ví không đủ tiền hoặc gas | Nạp thêm tiền vào ví |
| "Giao dịch thất bại" | Gas limit thấp hoặc lỗi contract | Thử lại với gas cao hơn |
| "Timeout" | Blockchain congestion | Đợi hoặc tăng gas price |

### Xử Lý Giao Dịch Pending

Nếu giao dịch pending quá lâu:
1. Kiểm tra trên block explorer (Etherscan, Polygonscan...)
2. Nếu pending: có thể cần speed up hoặc cancel trong MetaMask
3. Nếu confirmed: nhập Transaction Hash để xác minh thủ công

## Test Trên Testnet

### Lấy Test Token

1. **Sepolia ETH**: https://sepoliafaucet.com/
2. **Mumbai MATIC**: https://faucet.polygon.technology/
3. **BSC tBNB**: https://testnet.bnbchain.org/faucet-smart

### Test Flow

```bash
# 1. Đảm bảo server đang chạy với testnet config
cd backend
npm run dev

# 2. Frontend
cd frontend
npm start

# 3. Mở http://localhost:3000
# 4. Đăng nhập và thêm sản phẩm vào giỏ hàng
# 5. Chọn "Thanh toán Crypto" > Sepolia Testnet
# 6. Kết nối MetaMask (đã cài testnet và có test ETH)
# 7. Thanh toán và xác minh
```

## Tích Hợp Tỷ Giá Thực Tế

Hiện tại hệ thống sử dụng tỷ giá cố định. Để tích hợp tỷ giá thực tế:

### Option 1: Chainlink Price Feeds (Recommended)

```javascript
// Ví dụ lấy giá ETH/USD từ Chainlink
const { ethers } = require('ethers');

const CHAINLINK_ETH_USD = '0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419'; // Ethereum Mainnet

const priceFeedABI = [
  'function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)'
];

async function getETHPrice(provider) {
  const priceFeed = new ethers.Contract(CHAINLINK_ETH_USD, priceFeedABI, provider);
  const [, price] = await priceFeed.latestRoundData();
  return Number(price) / 1e8; // USD price
}
```

### Option 2: CoinGecko API

```javascript
async function getCryptoPrice(coinId) {
  const response = await fetch(
    `https://api.coingecko.com/api/v3/simple/price?ids=${coinId}&vs_currencies=usd,vnd`
  );
  return response.json();
}
```

## Production Checklist

- [ ] Tạo ví mới riêng cho việc nhận thanh toán
- [ ] Backup seed phrase an toàn
- [ ] Cấu hình mainnet RPC URLs với Infura/Alchemy
- [ ] Tích hợp tỷ giá thực tế (Chainlink hoặc API)
- [ ] Test đầy đủ trên testnet
- [ ] Thiết lập monitoring cho transactions
- [ ] Chuẩn bị quy trình xử lý dispute/refund
- [ ] Đào tạo support team về blockchain

## Hỗ Trợ

Nếu gặp vấn đề, liên hệ:
- Email: support@vha-atelier.com
- Telegram: @vha_support

## Changelog

### v1.0.0 (2024-12-09)
- Tích hợp thanh toán ETH, MATIC, BNB
- Hỗ trợ stablecoin USDT, USDC
- MetaMask wallet connection
- Xác minh giao dịch tự động
- Hỗ trợ testnet và mainnet
