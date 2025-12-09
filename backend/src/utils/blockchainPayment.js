const { ethers } = require('ethers');
const crypto = require('crypto');

// Supported Networks Configuration
const NETWORKS = {
  ethereum: {
    name: 'Ethereum Mainnet',
    chainId: 1,
    rpcUrl: process.env.ETHEREUM_RPC_URL || 'https://mainnet.infura.io/v3/YOUR_INFURA_KEY',
    symbol: 'ETH',
    decimals: 18,
    explorer: 'https://etherscan.io'
  },
  sepolia: {
    name: 'Sepolia Testnet',
    chainId: 11155111,
    rpcUrl: process.env.SEPOLIA_RPC_URL || 'https://sepolia.infura.io/v3/YOUR_INFURA_KEY',
    symbol: 'ETH',
    decimals: 18,
    explorer: 'https://sepolia.etherscan.io'
  },
  polygon: {
    name: 'Polygon Mainnet',
    chainId: 137,
    rpcUrl: process.env.POLYGON_RPC_URL || 'https://polygon-rpc.com',
    symbol: 'MATIC',
    decimals: 18,
    explorer: 'https://polygonscan.com'
  },
  mumbai: {
    name: 'Polygon Mumbai Testnet',
    chainId: 80001,
    rpcUrl: process.env.MUMBAI_RPC_URL || 'https://rpc-mumbai.maticvigil.com',
    symbol: 'MATIC',
    decimals: 18,
    explorer: 'https://mumbai.polygonscan.com'
  },
  bsc: {
    name: 'BNB Smart Chain',
    chainId: 56,
    rpcUrl: process.env.BSC_RPC_URL || 'https://bsc-dataseed.binance.org',
    symbol: 'BNB',
    decimals: 18,
    explorer: 'https://bscscan.com'
  },
  bscTestnet: {
    name: 'BSC Testnet',
    chainId: 97,
    rpcUrl: process.env.BSC_TESTNET_RPC_URL || 'https://data-seed-prebsc-1-s1.binance.org:8545',
    symbol: 'tBNB',
    decimals: 18,
    explorer: 'https://testnet.bscscan.com'
  }
};

// ERC20 Token ABI (minimal for balance and transfer)
const ERC20_ABI = [
  'function balanceOf(address owner) view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
  'function transfer(address to, uint amount) returns (bool)',
  'event Transfer(address indexed from, address indexed to, uint amount)'
];

// Supported Stablecoins
const STABLECOINS = {
  // Ethereum Mainnet
  1: {
    USDT: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    USDC: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    DAI: '0x6B175474E89094C44Da98b954EesD9dedeC66Bd19'
  },
  // Sepolia Testnet
  11155111: {
    USDT: '0x7169D38820dfd117C3FA1f22a697dBA58d90BA06', // Mock USDT
    USDC: '0x94a9D9AC8a22534E3FaCa9F4e7F2E2cf85d5E4C8', // Mock USDC
  },
  // Polygon Mainnet
  137: {
    USDT: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F',
    USDC: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
    DAI: '0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063'
  },
  // BSC Mainnet
  56: {
    USDT: '0x55d398326f99059fF775485246999027B3197955',
    USDC: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
    BUSD: '0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56'
  }
};

// Price feed for crypto to VND conversion (in production, use Chainlink or API)
const PRICE_FEEDS = {
  ETH: 85000000, // ~85,000,000 VND
  MATIC: 20000,  // ~20,000 VND
  BNB: 7500000,  // ~7,500,000 VND
  USDT: 25000,   // ~25,000 VND
  USDC: 25000,   // ~25,000 VND
  DAI: 25000,    // ~25,000 VND
  BUSD: 25000    // ~25,000 VND
};

/**
 * Get provider for a specific network
 */
const getProvider = (networkKey) => {
  const network = NETWORKS[networkKey];
  if (!network) {
    throw new Error(`Network ${networkKey} không được hỗ trợ`);
  }
  return new ethers.JsonRpcProvider(network.rpcUrl);
};

/**
 * Generate unique payment reference
 */
const generatePaymentReference = (orderId) => {
  const timestamp = Date.now().toString(36);
  const random = crypto.randomBytes(4).toString('hex');
  return `VHA-${orderId}-${timestamp}-${random}`.toUpperCase();
};

/**
 * Convert VND to crypto amount
 */
const convertVNDToCrypto = async (vndAmount, cryptoSymbol) => {
  const price = PRICE_FEEDS[cryptoSymbol.toUpperCase()];
  if (!price) {
    throw new Error(`Không hỗ trợ token ${cryptoSymbol}`);
  }
  
  // Add small buffer (1%) for price fluctuation
  const cryptoAmount = (vndAmount / price) * 1.01;
  
  return {
    amount: cryptoAmount,
    price: price,
    symbol: cryptoSymbol,
    vndAmount: vndAmount,
    rate: `1 ${cryptoSymbol} = ${price.toLocaleString('vi-VN')} VND`
  };
};

/**
 * Generate blockchain payment data for order
 */
const generateBlockchainPayment = async (orderData, options = {}) => {
  try {
    const {
      network = 'sepolia',
      token = 'ETH' // ETH, USDT, USDC, etc.
    } = options;

    const networkConfig = NETWORKS[network];
    if (!networkConfig) {
      throw new Error(`Network ${network} không được hỗ trợ`);
    }

    // Wallet address to receive payment
    const receiverAddress = process.env.BLOCKCHAIN_WALLET_ADDRESS;
    if (!receiverAddress) {
      throw new Error('Chưa cấu hình địa chỉ ví nhận thanh toán');
    }

    // Generate payment reference
    const paymentReference = generatePaymentReference(orderData.orderNumber);

    // Convert VND to crypto
    const conversion = await convertVNDToCrypto(orderData.total, token === 'ETH' ? networkConfig.symbol : token);

    // Format amount based on token
    const formattedAmount = token === 'ETH' || token === networkConfig.symbol
      ? ethers.formatEther(ethers.parseEther(conversion.amount.toFixed(18)))
      : conversion.amount.toFixed(6); // For stablecoins

    // Get token contract address if not native token
    let tokenAddress = null;
    if (token !== 'ETH' && token !== networkConfig.symbol) {
      const chainTokens = STABLECOINS[networkConfig.chainId];
      if (chainTokens && chainTokens[token]) {
        tokenAddress = chainTokens[token];
      }
    }

    const paymentData = {
      network: network,
      networkName: networkConfig.name,
      chainId: networkConfig.chainId,
      symbol: token,
      receiverAddress: receiverAddress,
      amount: formattedAmount,
      amountWei: token === 'ETH' || token === networkConfig.symbol 
        ? ethers.parseEther(conversion.amount.toFixed(18)).toString()
        : null,
      tokenAddress: tokenAddress,
      paymentReference: paymentReference,
      orderNumber: orderData.orderNumber,
      vndAmount: orderData.total,
      conversionRate: conversion.rate,
      explorer: networkConfig.explorer,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000), // 30 minutes
      createdAt: new Date()
    };

    // Generate payment instructions
    const instructions = generateBlockchainInstructions(paymentData);

    return {
      paymentData,
      instructions,
      status: 'pending'
    };
  } catch (error) {
    console.error('Error generating blockchain payment:', error);
    throw new Error(`Không thể tạo thanh toán blockchain: ${error.message}`);
  }
};

/**
 * Generate payment instructions
 */
const generateBlockchainInstructions = (paymentData) => {
  const isNativeToken = paymentData.tokenAddress === null;
  
  return {
    title: 'Thanh toán bằng Crypto',
    network: paymentData.networkName,
    steps: [
      '1. Mở ví crypto của bạn (MetaMask, Trust Wallet, v.v.)',
      `2. Đảm bảo đang ở mạng ${paymentData.networkName}`,
      `3. Gửi chính xác ${paymentData.amount} ${paymentData.symbol}`,
      `4. Đến địa chỉ: ${paymentData.receiverAddress}`,
      isNativeToken 
        ? '5. Xác nhận giao dịch trong ví'
        : `5. Hoặc approve token ${paymentData.symbol} trước khi transfer`,
      '6. Lưu lại Transaction Hash để xác minh'
    ],
    warnings: [
      `⚠️ Chỉ gửi ${paymentData.symbol} trên mạng ${paymentData.networkName}`,
      '⚠️ Gửi sai mạng sẽ mất tiền vĩnh viễn',
      '⚠️ Thanh toán có hiệu lực trong 30 phút'
    ],
    note: `Mã đơn hàng: ${paymentData.orderNumber} | Ref: ${paymentData.paymentReference}`
  };
};

/**
 * Verify blockchain transaction
 */
const verifyBlockchainTransaction = async (transactionHash, expectedPayment) => {
  try {
    const provider = getProvider(expectedPayment.network);
    
    // Get transaction receipt
    const receipt = await provider.getTransactionReceipt(transactionHash);
    
    if (!receipt) {
      return {
        success: false,
        status: 'pending',
        message: 'Giao dịch đang chờ xác nhận'
      };
    }

    if (receipt.status !== 1) {
      return {
        success: false,
        status: 'failed',
        message: 'Giao dịch thất bại trên blockchain'
      };
    }

    // Get transaction details
    const tx = await provider.getTransaction(transactionHash);

    // Verify receiver address
    const receiverAddress = process.env.BLOCKCHAIN_WALLET_ADDRESS.toLowerCase();
    
    // Check if it's a native token transfer or ERC20 transfer
    const isNativeTransfer = expectedPayment.tokenAddress === null;

    if (isNativeTransfer) {
      // Verify native token transfer
      if (tx.to.toLowerCase() !== receiverAddress) {
        return {
          success: false,
          status: 'invalid',
          message: 'Địa chỉ nhận không khớp'
        };
      }

      // Verify amount (with 5% tolerance for gas fluctuation)
      const expectedAmount = BigInt(expectedPayment.amountWei);
      const actualAmount = tx.value;
      const tolerance = expectedAmount * BigInt(5) / BigInt(100);

      if (actualAmount < expectedAmount - tolerance) {
        return {
          success: false,
          status: 'insufficient',
          message: `Số tiền không đủ. Cần: ${expectedPayment.amount} ${expectedPayment.symbol}`
        };
      }

      return {
        success: true,
        status: 'confirmed',
        message: 'Thanh toán blockchain thành công',
        transactionHash: transactionHash,
        blockNumber: receipt.blockNumber,
        from: tx.from,
        to: tx.to,
        amount: ethers.formatEther(actualAmount),
        symbol: expectedPayment.symbol,
        network: expectedPayment.network,
        confirmedAt: new Date(),
        explorerUrl: `${NETWORKS[expectedPayment.network].explorer}/tx/${transactionHash}`
      };
    } else {
      // Verify ERC20 token transfer
      const tokenContract = new ethers.Contract(
        expectedPayment.tokenAddress,
        ERC20_ABI,
        provider
      );

      // Parse transfer events from logs
      const transferLogs = receipt.logs.filter(
        log => log.address.toLowerCase() === expectedPayment.tokenAddress.toLowerCase()
      );

      for (const log of transferLogs) {
        try {
          const parsed = tokenContract.interface.parseLog({
            topics: log.topics,
            data: log.data
          });

          if (parsed && parsed.name === 'Transfer') {
            const to = parsed.args.to.toLowerCase();
            const amount = parsed.args.amount;

            if (to === receiverAddress) {
              const decimals = await tokenContract.decimals();
              const formattedAmount = ethers.formatUnits(amount, decimals);

              return {
                success: true,
                status: 'confirmed',
                message: 'Thanh toán token thành công',
                transactionHash: transactionHash,
                blockNumber: receipt.blockNumber,
                from: parsed.args.from,
                to: to,
                amount: formattedAmount,
                symbol: expectedPayment.symbol,
                network: expectedPayment.network,
                confirmedAt: new Date(),
                explorerUrl: `${NETWORKS[expectedPayment.network].explorer}/tx/${transactionHash}`
              };
            }
          }
        } catch (e) {
          continue;
        }
      }

      return {
        success: false,
        status: 'invalid',
        message: 'Không tìm thấy giao dịch chuyển token hợp lệ'
      };
    }
  } catch (error) {
    console.error('Error verifying blockchain transaction:', error);
    return {
      success: false,
      status: 'error',
      message: `Lỗi xác minh giao dịch: ${error.message}`
    };
  }
};

/**
 * Check transaction status
 */
const checkTransactionStatus = async (transactionHash, network) => {
  try {
    const provider = getProvider(network);
    const receipt = await provider.getTransactionReceipt(transactionHash);

    if (!receipt) {
      return {
        status: 'pending',
        confirmations: 0,
        message: 'Giao dịch đang chờ xác nhận'
      };
    }

    const currentBlock = await provider.getBlockNumber();
    const confirmations = currentBlock - receipt.blockNumber;

    return {
      status: receipt.status === 1 ? 'confirmed' : 'failed',
      confirmations: confirmations,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed.toString(),
      message: receipt.status === 1 
        ? `Giao dịch đã được xác nhận (${confirmations} confirmations)`
        : 'Giao dịch thất bại'
    };
  } catch (error) {
    console.error('Error checking transaction status:', error);
    throw new Error(`Lỗi kiểm tra trạng thái giao dịch: ${error.message}`);
  }
};

/**
 * Get supported networks list
 */
const getSupportedNetworks = () => {
  return Object.entries(NETWORKS).map(([key, config]) => ({
    key,
    name: config.name,
    chainId: config.chainId,
    symbol: config.symbol,
    isTestnet: key.includes('Testnet') || key.includes('sepolia') || key.includes('mumbai'),
    tokens: STABLECOINS[config.chainId] 
      ? ['Native', ...Object.keys(STABLECOINS[config.chainId])]
      : ['Native']
  }));
};

/**
 * Get wallet balance
 */
const getWalletBalance = async (address, network, tokenAddress = null) => {
  try {
    const provider = getProvider(network);
    const networkConfig = NETWORKS[network];

    if (!tokenAddress) {
      // Get native token balance
      const balance = await provider.getBalance(address);
      return {
        balance: ethers.formatEther(balance),
        symbol: networkConfig.symbol,
        network: network
      };
    } else {
      // Get ERC20 token balance
      const tokenContract = new ethers.Contract(tokenAddress, ERC20_ABI, provider);
      const balance = await tokenContract.balanceOf(address);
      const decimals = await tokenContract.decimals();
      const symbol = await tokenContract.symbol();

      return {
        balance: ethers.formatUnits(balance, decimals),
        symbol: symbol,
        network: network,
        tokenAddress: tokenAddress
      };
    }
  } catch (error) {
    console.error('Error getting wallet balance:', error);
    throw new Error(`Lỗi lấy số dư ví: ${error.message}`);
  }
};

/**
 * Check if blockchain payment is expired
 */
const isBlockchainPaymentExpired = (paymentData) => {
  if (!paymentData || !paymentData.expiresAt) {
    return true;
  }
  return new Date() > new Date(paymentData.expiresAt);
};

/**
 * Generate payment receipt
 */
const generateBlockchainReceipt = (orderData, verificationResult) => {
  return {
    receiptNumber: `BLK-${orderData.orderNumber}`,
    orderNumber: orderData.orderNumber,
    paymentMethod: 'blockchain',
    network: verificationResult.network,
    transactionHash: verificationResult.transactionHash,
    from: verificationResult.from,
    to: verificationResult.to,
    amount: verificationResult.amount,
    symbol: verificationResult.symbol,
    blockNumber: verificationResult.blockNumber,
    confirmedAt: verificationResult.confirmedAt,
    explorerUrl: verificationResult.explorerUrl,
    vndAmount: orderData.total,
    createdAt: new Date()
  };
};

module.exports = {
  NETWORKS,
  STABLECOINS,
  generateBlockchainPayment,
  generateBlockchainInstructions,
  verifyBlockchainTransaction,
  checkTransactionStatus,
  getSupportedNetworks,
  getWalletBalance,
  isBlockchainPaymentExpired,
  generateBlockchainReceipt,
  convertVNDToCrypto
};
