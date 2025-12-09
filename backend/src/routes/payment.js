const express = require('express');
const router = express.Router();
const {
  generatePaymentQR,
  generateBankTransferQR,
  generatePaymentInstructions,
  verifyPayment,
  generatePaymentSummary,
  isPaymentExpired,
  generatePaymentReceipt
} = require('../utils/qrPayment');
const {
  generateBlockchainPayment,
  verifyBlockchainTransaction,
  checkTransactionStatus,
  getSupportedNetworks,
  isBlockchainPaymentExpired,
  generateBlockchainReceipt
} = require('../utils/blockchainPayment');
const {
  authenticateToken,
  requireAdmin
} = require('../middleware/auth');
const {
  validateObjectId
} = require('../middleware/validation');
const Order = require('../models/Order');
const AppError = require('../utils/appError');
const asyncHandler = require('../utils/asyncHandler');

// @desc    Test payment QR generation
// @route   POST /api/payment/test-qr
// @access  Private
const testPaymentQR = asyncHandler(async (req, res) => {
  const { amount, description } = req.body;

  try {
    const qrData = generatePaymentQR({
      amount,
      description: description || 'Test Payment',
      orderId: 'test-' + Date.now()
    });

    res.json({
      success: true,
      message: 'QR code generated successfully',
      data: {
        qrCode: qrData.qrCode,
        amount,
        description,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000) // 15 minutes
      }
    });
  } catch (error) {
    throw new AppError('Failed to generate QR code', 500);
  }
});

// @desc    Generate payment QR code for order
// @route   POST /api/payment/:orderId/qr
// @access  Private
const generateOrderPaymentQR = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { paymentMethod = 'qr_code' } = req.body;

  const order = await Order.findById(orderId)
    .populate('user', 'firstName lastName email');

  if (!order) {
    throw new AppError('Đơn hàng không tồn tại', 404);
  }

  // Check if user can access this order
  if (req.user.role !== 'admin' && order.user._id.toString() !== req.user._id.toString()) {
    throw new AppError('Không có quyền truy cập đơn hàng này', 403);
  }

  // Check if payment is expired
  if (isPaymentExpired(order)) {
    throw new AppError('Mã thanh toán đã hết hạn', 400);
  }

  // Check if already paid
  if (order.paymentStatus === 'paid') {
    throw new AppError('Đơn hàng đã được thanh toán', 400);
  }

  let qrData;
  
  if (paymentMethod === 'qr_code') {
    qrData = await generatePaymentQR(order);
  } else if (paymentMethod === 'bank_transfer') {
    qrData = await generateBankTransferQR(order);
  } else {
    throw new AppError('Phương thức thanh toán không được hỗ trợ', 400);
  }

  // Update order with QR code data
  order.paymentDetails.qrCode = qrData.qrCodeDataURL;
  order.paymentMethod = paymentMethod;
  await order.save();

  const paymentInstructions = generatePaymentInstructions(order, paymentMethod);
  const paymentSummary = generatePaymentSummary(order);

  res.json({
    success: true,
    message: 'Tạo mã thanh toán thành công',
    data: {
      qrCode: qrData.qrCodeDataURL,
      paymentData: qrData.paymentData,
      instructions: paymentInstructions,
      summary: paymentSummary,
      expiresAt: qrData.expiresAt
    }
  });
});

// @desc    Verify payment
// @route   POST /api/payment/:orderId/verify
// @access  Private
const verifyOrderPayment = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { transactionId } = req.body;

  const order = await Order.findById(orderId);

  if (!order) {
    throw new AppError('Đơn hàng không tồn tại', 404);
  }

  // Check if user can access this order
  if (req.user.role !== 'admin' && order.user._id.toString() !== req.user._id.toString()) {
    throw new AppError('Không có quyền truy cập đơn hàng này', 403);
  }

  // Check if already paid
  if (order.paymentStatus === 'paid') {
    throw new AppError('Đơn hàng đã được thanh toán', 400);
  }

  // Verify payment
  const verificationResult = await verifyPayment(order.orderNumber, transactionId);

  if (verificationResult.success) {
    // Mark order as paid
    await order.markAsPaid(transactionId);
    
    // Update order status
    await order.updateStatus('confirmed', 'Thanh toán thành công');

    const receipt = generatePaymentReceipt(order, verificationResult);

    res.json({
      success: true,
      message: 'Xác minh thanh toán thành công',
      data: {
        order: order,
        receipt: receipt
      }
    });
  } else {
    res.status(400).json({
      success: false,
      message: verificationResult.message
    });
  }
});

// @desc    Get payment status
// @route   GET /api/payment/:orderId/status
// @access  Private
const getPaymentStatus = asyncHandler(async (req, res) => {
  const { orderId } = req.params;

  const order = await Order.findById(orderId);

  if (!order) {
    throw new AppError('Đơn hàng không tồn tại', 404);
  }

  // Check if user can access this order
  if (req.user.role !== 'admin' && order.user._id.toString() !== req.user._id.toString()) {
    throw new AppError('Không có quyền truy cập đơn hàng này', 403);
  }

  const paymentSummary = generatePaymentSummary(order);
  const isExpired = isPaymentExpired(order);

  res.json({
    success: true,
    data: {
      paymentStatus: order.paymentStatus,
      orderStatus: order.status,
      summary: paymentSummary,
      isExpired: isExpired,
      qrCode: order.paymentDetails.qrCode,
      paidAt: order.paymentDetails.paidAt,
      transactionId: order.paymentDetails.transactionId
    }
  });
});

// @desc    Get payment receipt
// @route   GET /api/payment/:orderId/receipt
// @access  Private
const getPaymentReceipt = asyncHandler(async (req, res) => {
  const { orderId } = req.params;

  const order = await Order.findById(orderId)
    .populate('user', 'firstName lastName email')
    .populate('items.product', 'name images');

  if (!order) {
    throw new AppError('Đơn hàng không tồn tại', 404);
  }

  // Check if user can access this order
  if (req.user.role !== 'admin' && order.user._id.toString() !== req.user._id.toString()) {
    throw new AppError('Không có quyền truy cập đơn hàng này', 403);
  }

  // Check if order is paid
  if (order.paymentStatus !== 'paid') {
    throw new AppError('Đơn hàng chưa được thanh toán', 400);
  }

  const receipt = generatePaymentReceipt(order, order.paymentDetails);

  res.json({
    success: true,
    data: { receipt }
  });
});

// @desc    Cancel payment
// @route   POST /api/payment/:orderId/cancel
// @access  Private
const cancelPayment = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { reason } = req.body;

  const order = await Order.findById(orderId);

  if (!order) {
    throw new AppError('Đơn hàng không tồn tại', 404);
  }

  // Check if user can access this order
  if (req.user.role !== 'admin' && order.user._id.toString() !== req.user._id.toString()) {
    throw new AppError('Không có quyền truy cập đơn hàng này', 403);
  }

  // Check if already paid
  if (order.paymentStatus === 'paid') {
    throw new AppError('Không thể hủy thanh toán đã hoàn thành', 400);
  }

  // Cancel payment
  order.paymentStatus = 'failed';
  order.paymentDetails.qrCode = null;
  await order.save();

  // Update order status
  await order.updateStatus('cancelled', reason || 'Hủy thanh toán');

  res.json({
    success: true,
    message: 'Hủy thanh toán thành công'
  });
});

// ==================== BLOCKCHAIN PAYMENT ROUTES ====================

// @desc    Get supported blockchain networks
// @route   GET /api/payment/blockchain/networks
// @access  Public
const getBlockchainNetworks = asyncHandler(async (req, res) => {
  const networks = getSupportedNetworks();
  
  res.json({
    success: true,
    data: { networks }
  });
});

// @desc    Generate blockchain payment for order
// @route   POST /api/payment/:orderId/blockchain
// @access  Private
const generateBlockchainOrderPayment = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { network = 'sepolia', token = 'ETH' } = req.body;

  const order = await Order.findById(orderId)
    .populate('user', 'firstName lastName email');

  if (!order) {
    throw new AppError('Đơn hàng không tồn tại', 404);
  }

  // Check if user can access this order
  if (req.user.role !== 'admin' && order.user._id.toString() !== req.user._id.toString()) {
    throw new AppError('Không có quyền truy cập đơn hàng này', 403);
  }

  // Check if already paid
  if (order.paymentStatus === 'paid') {
    throw new AppError('Đơn hàng đã được thanh toán', 400);
  }

  // Check if previous blockchain payment is still valid
  if (order.paymentDetails.blockchain && 
      !isBlockchainPaymentExpired(order.paymentDetails.blockchain)) {
    return res.json({
      success: true,
      message: 'Thông tin thanh toán blockchain đã tồn tại',
      data: {
        paymentData: order.paymentDetails.blockchain,
        instructions: {
          title: 'Thanh toán bằng Crypto',
          network: order.paymentDetails.blockchain.networkName,
          steps: [
            '1. Mở ví crypto của bạn (MetaMask, Trust Wallet, v.v.)',
            `2. Đảm bảo đang ở mạng ${order.paymentDetails.blockchain.networkName}`,
            `3. Gửi chính xác ${order.paymentDetails.blockchain.amount} ${order.paymentDetails.blockchain.symbol}`,
            `4. Đến địa chỉ: ${order.paymentDetails.blockchain.receiverAddress}`,
            '5. Xác nhận giao dịch trong ví',
            '6. Lưu lại Transaction Hash để xác minh'
          ]
        }
      }
    });
  }

  // Generate new blockchain payment
  const blockchainPayment = await generateBlockchainPayment(order, { network, token });

  // Update order with blockchain payment data
  order.paymentMethod = 'blockchain';
  order.paymentDetails.blockchain = blockchainPayment.paymentData;
  await order.save();

  res.json({
    success: true,
    message: 'Tạo thanh toán blockchain thành công',
    data: blockchainPayment
  });
});

// @desc    Verify blockchain payment
// @route   POST /api/payment/:orderId/blockchain/verify
// @access  Private
const verifyBlockchainOrderPayment = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { transactionHash } = req.body;

  if (!transactionHash) {
    throw new AppError('Vui lòng cung cấp Transaction Hash', 400);
  }

  const order = await Order.findById(orderId);

  if (!order) {
    throw new AppError('Đơn hàng không tồn tại', 404);
  }

  // Check if user can access this order
  if (req.user.role !== 'admin' && order.user._id.toString() !== req.user._id.toString()) {
    throw new AppError('Không có quyền truy cập đơn hàng này', 403);
  }

  // Check if already paid
  if (order.paymentStatus === 'paid') {
    throw new AppError('Đơn hàng đã được thanh toán', 400);
  }

  // Check if blockchain payment data exists
  if (!order.paymentDetails.blockchain) {
    throw new AppError('Không tìm thấy thông tin thanh toán blockchain', 400);
  }

  // Verify the transaction
  const verificationResult = await verifyBlockchainTransaction(
    transactionHash,
    order.paymentDetails.blockchain
  );

  if (verificationResult.success) {
    // Update order as paid
    order.paymentStatus = 'paid';
    order.paymentDetails.blockchain.transactionHash = transactionHash;
    order.paymentDetails.blockchain.blockNumber = verificationResult.blockNumber;
    order.paymentDetails.blockchain.fromAddress = verificationResult.from;
    order.paymentDetails.blockchain.confirmedAt = verificationResult.confirmedAt;
    order.paymentDetails.blockchain.explorerUrl = verificationResult.explorerUrl;
    order.paymentDetails.paidAt = new Date();
    order.paymentDetails.transactionId = transactionHash;
    
    await order.save();

    // Update order status
    await order.updateStatus('confirmed', 'Thanh toán blockchain thành công');

    // Generate receipt
    const receipt = generateBlockchainReceipt(order, verificationResult);

    res.json({
      success: true,
      message: 'Xác minh thanh toán blockchain thành công',
      data: {
        order: order,
        verification: verificationResult,
        receipt: receipt
      }
    });
  } else {
    res.status(400).json({
      success: false,
      message: verificationResult.message,
      data: {
        status: verificationResult.status
      }
    });
  }
});

// @desc    Check blockchain transaction status
// @route   GET /api/payment/:orderId/blockchain/status
// @access  Private
const getBlockchainPaymentStatus = asyncHandler(async (req, res) => {
  const { orderId } = req.params;

  const order = await Order.findById(orderId);

  if (!order) {
    throw new AppError('Đơn hàng không tồn tại', 404);
  }

  // Check if user can access this order
  if (req.user.role !== 'admin' && order.user._id.toString() !== req.user._id.toString()) {
    throw new AppError('Không có quyền truy cập đơn hàng này', 403);
  }

  const blockchainData = order.paymentDetails.blockchain;

  if (!blockchainData) {
    throw new AppError('Không tìm thấy thông tin thanh toán blockchain', 400);
  }

  let transactionStatus = null;

  // If transaction hash exists, check its status
  if (blockchainData.transactionHash) {
    transactionStatus = await checkTransactionStatus(
      blockchainData.transactionHash,
      blockchainData.network
    );
  }

  res.json({
    success: true,
    data: {
      paymentStatus: order.paymentStatus,
      orderStatus: order.status,
      blockchain: {
        ...blockchainData,
        isExpired: isBlockchainPaymentExpired(blockchainData)
      },
      transactionStatus: transactionStatus
    }
  });
});

// @desc    Get blockchain payment receipt
// @route   GET /api/payment/:orderId/blockchain/receipt
// @access  Private
const getBlockchainPaymentReceipt = asyncHandler(async (req, res) => {
  const { orderId } = req.params;

  const order = await Order.findById(orderId)
    .populate('user', 'firstName lastName email')
    .populate('items.product', 'name images');

  if (!order) {
    throw new AppError('Đơn hàng không tồn tại', 404);
  }

  // Check if user can access this order
  if (req.user.role !== 'admin' && order.user._id.toString() !== req.user._id.toString()) {
    throw new AppError('Không có quyền truy cập đơn hàng này', 403);
  }

  // Check if order is paid
  if (order.paymentStatus !== 'paid' || !order.paymentDetails.blockchain?.transactionHash) {
    throw new AppError('Đơn hàng chưa được thanh toán bằng blockchain', 400);
  }

  const receipt = {
    receiptNumber: `BLK-${order.orderNumber}`,
    orderNumber: order.orderNumber,
    customer: {
      name: `${order.user.firstName} ${order.user.lastName}`,
      email: order.user.email
    },
    items: order.items.map(item => ({
      name: item.name,
      quantity: item.quantity,
      price: item.price,
      total: item.price * item.quantity
    })),
    subtotal: order.subtotal,
    shippingCost: order.shippingCost,
    total: order.total,
    payment: {
      method: 'blockchain',
      network: order.paymentDetails.blockchain.networkName,
      transactionHash: order.paymentDetails.blockchain.transactionHash,
      from: order.paymentDetails.blockchain.fromAddress,
      to: order.paymentDetails.blockchain.receiverAddress,
      amount: order.paymentDetails.blockchain.amount,
      symbol: order.paymentDetails.blockchain.symbol,
      blockNumber: order.paymentDetails.blockchain.blockNumber,
      confirmedAt: order.paymentDetails.blockchain.confirmedAt,
      explorerUrl: order.paymentDetails.blockchain.explorerUrl
    },
    createdAt: order.createdAt
  };

  res.json({
    success: true,
    data: { receipt }
  });
});

// ==================== ROUTES ====================

// Public routes
router.get('/blockchain/networks', getBlockchainNetworks);

// Protected routes
router.use(authenticateToken);

router.post('/test-qr', authenticateToken, testPaymentQR);
router.post('/:orderId/qr', validateObjectId('orderId'), generateOrderPaymentQR);
router.post('/:orderId/verify', validateObjectId('orderId'), verifyOrderPayment);
router.get('/:orderId/status', validateObjectId('orderId'), getPaymentStatus);
router.get('/:orderId/receipt', validateObjectId('orderId'), getPaymentReceipt);
router.post('/:orderId/cancel', validateObjectId('orderId'), cancelPayment);

// Blockchain routes
router.post('/:orderId/blockchain', validateObjectId('orderId'), generateBlockchainOrderPayment);
router.post('/:orderId/blockchain/verify', validateObjectId('orderId'), verifyBlockchainOrderPayment);
router.get('/:orderId/blockchain/status', validateObjectId('orderId'), getBlockchainPaymentStatus);
router.get('/:orderId/blockchain/receipt', validateObjectId('orderId'), getBlockchainPaymentReceipt);

module.exports = router;
