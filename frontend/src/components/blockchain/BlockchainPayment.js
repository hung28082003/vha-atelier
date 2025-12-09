import React, { useState, useEffect, useCallback } from 'react';
import { ethers } from 'ethers';
import toast from 'react-hot-toast';

// Supported Networks
const NETWORKS = {
  ethereum: {
    chainId: '0x1',
    chainName: 'Ethereum Mainnet',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: ['https://mainnet.infura.io/v3/'],
    blockExplorerUrls: ['https://etherscan.io']
  },
  sepolia: {
    chainId: '0xaa36a7',
    chainName: 'Sepolia Testnet',
    nativeCurrency: { name: 'SepoliaETH', symbol: 'ETH', decimals: 18 },
    rpcUrls: ['https://sepolia.infura.io/v3/'],
    blockExplorerUrls: ['https://sepolia.etherscan.io']
  },
  polygon: {
    chainId: '0x89',
    chainName: 'Polygon Mainnet',
    nativeCurrency: { name: 'MATIC', symbol: 'MATIC', decimals: 18 },
    rpcUrls: ['https://polygon-rpc.com'],
    blockExplorerUrls: ['https://polygonscan.com']
  },
  mumbai: {
    chainId: '0x13881',
    chainName: 'Polygon Mumbai',
    nativeCurrency: { name: 'MATIC', symbol: 'MATIC', decimals: 18 },
    rpcUrls: ['https://rpc-mumbai.maticvigil.com'],
    blockExplorerUrls: ['https://mumbai.polygonscan.com']
  },
  bsc: {
    chainId: '0x38',
    chainName: 'BNB Smart Chain',
    nativeCurrency: { name: 'BNB', symbol: 'BNB', decimals: 18 },
    rpcUrls: ['https://bsc-dataseed.binance.org'],
    blockExplorerUrls: ['https://bscscan.com']
  },
  bscTestnet: {
    chainId: '0x61',
    chainName: 'BSC Testnet',
    nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
    rpcUrls: ['https://data-seed-prebsc-1-s1.binance.org:8545'],
    blockExplorerUrls: ['https://testnet.bscscan.com']
  }
};

const BlockchainPayment = ({
  paymentData,
  onPaymentComplete,
  onPaymentError,
  isLoading = false
}) => {
  const [walletConnected, setWalletConnected] = useState(false);
  const [walletAddress, setWalletAddress] = useState('');
  const [currentChainId, setCurrentChainId] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transactionHash, setTransactionHash] = useState('');
  const [transactionStatus, setTransactionStatus] = useState('idle'); // idle, pending, confirming, confirmed, failed
  const [errorMessage, setErrorMessage] = useState('');
  const [manualTxHash, setManualTxHash] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);

  // Check if MetaMask is installed
  const isMetaMaskInstalled = () => {
    return typeof window !== 'undefined' && typeof window.ethereum !== 'undefined';
  };

  // Get current chain ID
  const getCurrentChainId = useCallback(async () => {
    if (isMetaMaskInstalled()) {
      try {
        const chainId = await window.ethereum.request({ method: 'eth_chainId' });
        setCurrentChainId(chainId);
        return chainId;
      } catch (error) {
        console.error('Error getting chain ID:', error);
      }
    }
    return null;
  }, []);

  // Connect wallet
  const connectWallet = async () => {
    if (!isMetaMaskInstalled()) {
      toast.error('Vui lòng cài đặt MetaMask!');
      window.open('https://metamask.io/download/', '_blank');
      return;
    }

    try {
      setIsProcessing(true);
      const accounts = await window.ethereum.request({
        method: 'eth_requestAccounts'
      });

      if (accounts.length > 0) {
        setWalletAddress(accounts[0]);
        setWalletConnected(true);
        await getCurrentChainId();
        toast.success('Kết nối ví thành công!');
      }
    } catch (error) {
      console.error('Error connecting wallet:', error);
      if (error.code === 4001) {
        toast.error('Bạn đã từ chối kết nối ví');
      } else {
        toast.error('Lỗi kết nối ví: ' + error.message);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Switch network
  const switchNetwork = async (networkKey) => {
    if (!isMetaMaskInstalled()) return;

    const network = NETWORKS[networkKey];
    if (!network) return;

    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: network.chainId }]
      });
      await getCurrentChainId();
    } catch (switchError) {
      // Network not added, try to add it
      if (switchError.code === 4902) {
        try {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [network]
          });
          await getCurrentChainId();
        } catch (addError) {
          console.error('Error adding network:', addError);
          toast.error('Không thể thêm mạng: ' + addError.message);
        }
      } else {
        console.error('Error switching network:', switchError);
        toast.error('Không thể chuyển mạng: ' + switchError.message);
      }
    }
  };

  // Send payment transaction
  const sendPayment = async () => {
    if (!walletConnected || !paymentData) {
      toast.error('Vui lòng kết nối ví trước');
      return;
    }

    setIsProcessing(true);
    setTransactionStatus('pending');
    setErrorMessage('');

    try {
      // Switch to correct network if needed
      const targetNetwork = NETWORKS[paymentData.network];
      if (targetNetwork && currentChainId !== targetNetwork.chainId) {
        await switchNetwork(paymentData.network);
      }

      // Create provider and signer
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();

      let tx;

      // Check if it's a native token or ERC20 token payment
      if (!paymentData.tokenAddress) {
        // Native token payment (ETH, MATIC, BNB)
        tx = await signer.sendTransaction({
          to: paymentData.receiverAddress,
          value: ethers.parseEther(paymentData.amount)
        });
      } else {
        // ERC20 token payment
        const tokenContract = new ethers.Contract(
          paymentData.tokenAddress,
          [
            'function transfer(address to, uint amount) returns (bool)',
            'function decimals() view returns (uint8)'
          ],
          signer
        );

        const decimals = await tokenContract.decimals();
        const amount = ethers.parseUnits(paymentData.amount, decimals);
        
        tx = await tokenContract.transfer(paymentData.receiverAddress, amount);
      }

      setTransactionHash(tx.hash);
      setTransactionStatus('confirming');
      toast.success('Giao dịch đã gửi! Đang chờ xác nhận...');

      // Wait for transaction confirmation
      const receipt = await tx.wait();

      if (receipt.status === 1) {
        setTransactionStatus('confirmed');
        toast.success('Thanh toán thành công!');
        
        if (onPaymentComplete) {
          onPaymentComplete({
            transactionHash: tx.hash,
            blockNumber: receipt.blockNumber,
            from: receipt.from,
            to: receipt.to
          });
        }
      } else {
        setTransactionStatus('failed');
        setErrorMessage('Giao dịch thất bại trên blockchain');
        toast.error('Giao dịch thất bại');
        
        if (onPaymentError) {
          onPaymentError('Giao dịch thất bại trên blockchain');
        }
      }
    } catch (error) {
      console.error('Payment error:', error);
      setTransactionStatus('failed');
      
      let errorMsg = 'Lỗi thanh toán';
      if (error.code === 'ACTION_REJECTED' || error.code === 4001) {
        errorMsg = 'Bạn đã từ chối giao dịch';
      } else if (error.code === 'INSUFFICIENT_FUNDS') {
        errorMsg = 'Số dư không đủ để thanh toán';
      } else if (error.message) {
        errorMsg = error.message;
      }

      setErrorMessage(errorMsg);
      toast.error(errorMsg);
      
      if (onPaymentError) {
        onPaymentError(errorMsg);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle manual transaction hash verification
  const handleManualVerify = () => {
    if (!manualTxHash || manualTxHash.length < 66) {
      toast.error('Vui lòng nhập Transaction Hash hợp lệ');
      return;
    }

    if (onPaymentComplete) {
      onPaymentComplete({
        transactionHash: manualTxHash,
        manual: true
      });
    }
  };

  // Listen for account changes
  useEffect(() => {
    if (isMetaMaskInstalled()) {
      window.ethereum.on('accountsChanged', (accounts) => {
        if (accounts.length === 0) {
          setWalletConnected(false);
          setWalletAddress('');
        } else {
          setWalletAddress(accounts[0]);
        }
      });

      window.ethereum.on('chainChanged', (chainId) => {
        setCurrentChainId(chainId);
      });

      // Check if already connected
      window.ethereum.request({ method: 'eth_accounts' }).then((accounts) => {
        if (accounts.length > 0) {
          setWalletAddress(accounts[0]);
          setWalletConnected(true);
          getCurrentChainId();
        }
      });
    }

    return () => {
      if (isMetaMaskInstalled()) {
        window.ethereum.removeAllListeners('accountsChanged');
        window.ethereum.removeAllListeners('chainChanged');
      }
    };
  }, [getCurrentChainId]);

  // Format address for display
  const formatAddress = (address) => {
    if (!address) return '';
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  // Copy to clipboard
  const copyToClipboard = (text, label) => {
    navigator.clipboard.writeText(text);
    toast.success(`Đã sao chép ${label}!`);
  };

  if (!paymentData) {
    return (
      <div className="bg-white rounded-2xl shadow-lg p-6 text-center">
        <div className="animate-pulse">
          <div className="h-8 bg-earth-200 rounded w-3/4 mx-auto mb-4"></div>
          <div className="h-4 bg-earth-200 rounded w-1/2 mx-auto"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl shadow-lg p-6">
      {/* Header */}
      <div className="text-center mb-6">
        <div className="w-16 h-16 bg-gradient-to-r from-purple-500 to-blue-500 rounded-full flex items-center justify-center mx-auto mb-4">
          <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
        </div>
        <h2 className="text-2xl font-bold text-earth-900 mb-2">Thanh toán Crypto</h2>
        <p className="text-earth-600">Thanh toán bằng cryptocurrency</p>
      </div>

      {/* Network Info */}
      <div className="bg-gradient-to-r from-purple-50 to-blue-50 rounded-xl p-4 mb-6">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-earth-600">Mạng blockchain</span>
          <span className="font-semibold text-purple-700">{paymentData.networkName}</span>
        </div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-earth-600">Token</span>
          <span className="font-semibold text-purple-700">{paymentData.symbol}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-sm text-earth-600">Tỷ giá</span>
          <span className="text-sm text-earth-600">{paymentData.conversionRate}</span>
        </div>
      </div>

      {/* Payment Amount */}
      <div className="bg-earth-50 rounded-xl p-4 mb-6">
        <div className="text-center">
          <p className="text-sm text-earth-600 mb-1">Số tiền cần thanh toán</p>
          <p className="text-3xl font-black text-warm-terracotta">
            {paymentData.amount} {paymentData.symbol}
          </p>
          <p className="text-sm text-earth-500 mt-1">
            ≈ {Number(paymentData.vndAmount).toLocaleString('vi-VN')} VND
          </p>
        </div>
      </div>

      {/* Receiver Address */}
      <div className="mb-6">
        <label className="block text-sm font-medium text-earth-700 mb-2">
          Địa chỉ ví nhận
        </label>
        <div className="flex items-center bg-earth-100 rounded-xl p-3">
          <code className="flex-1 text-xs text-earth-800 break-all">
            {paymentData.receiverAddress}
          </code>
          <button
            onClick={() => copyToClipboard(paymentData.receiverAddress, 'địa chỉ')}
            className="ml-2 p-2 text-earth-600 hover:text-warm-terracotta transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </button>
        </div>
      </div>

      {/* Wallet Connection */}
      {!walletConnected ? (
        <button
          onClick={connectWallet}
          disabled={isProcessing}
          className="w-full btn bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white py-4 rounded-xl font-semibold mb-4 disabled:opacity-50 flex items-center justify-center"
        >
          {isProcessing ? (
            <>
              <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Đang kết nối...
            </>
          ) : (
            <>
              <svg className="w-6 h-6 mr-2" fill="currentColor" viewBox="0 0 24 24">
                <path d="M21.64 14.75c-.12-.47-.29-.92-.5-1.35l.71-.71a1 1 0 10-1.42-1.42l-.67.67a8 8 0 00-1.77-1.77l.67-.67a1 1 0 10-1.42-1.42l-.71.71c-.43-.21-.88-.38-1.35-.5V7.5a1 1 0 10-2 0v.79c-.47.12-.92.29-1.35.5l-.71-.71a1 1 0 10-1.42 1.42l.67.67a8 8 0 00-1.77 1.77l-.67-.67a1 1 0 10-1.42 1.42l.71.71c-.21.43-.38.88-.5 1.35H3.5a1 1 0 100 2h.79c.12.47.29.92.5 1.35l-.71.71a1 1 0 101.42 1.42l.67-.67a8 8 0 001.77 1.77l-.67.67a1 1 0 101.42 1.42l.71-.71c.43.21.88.38 1.35.5v.79a1 1 0 102 0v-.79c.47-.12.92-.29 1.35-.5l.71.71a1 1 0 101.42-1.42l-.67-.67a8 8 0 001.77-1.77l.67.67a1 1 0 101.42-1.42l-.71-.71c.21-.43.38-.88.5-1.35h.79a1 1 0 100-2h-.79zM12 18a6 6 0 110-12 6 6 0 010 12z"/>
              </svg>
              Kết nối ví MetaMask
            </>
          )}
        </button>
      ) : (
        <div className="space-y-4">
          {/* Connected Wallet Info */}
          <div className="bg-green-50 border border-green-200 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <div className="w-3 h-3 bg-green-500 rounded-full mr-2 animate-pulse"></div>
                <span className="text-green-700 font-medium">Đã kết nối</span>
              </div>
              <span className="text-green-800 font-mono">{formatAddress(walletAddress)}</span>
            </div>
          </div>

          {/* Transaction Status */}
          {transactionStatus !== 'idle' && (
            <div className={`rounded-xl p-4 ${
              transactionStatus === 'confirmed' ? 'bg-green-50 border border-green-200' :
              transactionStatus === 'failed' ? 'bg-red-50 border border-red-200' :
              'bg-yellow-50 border border-yellow-200'
            }`}>
              <div className="flex items-center">
                {transactionStatus === 'pending' && (
                  <>
                    <svg className="animate-spin h-5 w-5 text-yellow-600 mr-2" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <span className="text-yellow-700">Đang gửi giao dịch...</span>
                  </>
                )}
                {transactionStatus === 'confirming' && (
                  <>
                    <svg className="animate-spin h-5 w-5 text-yellow-600 mr-2" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <span className="text-yellow-700">Đang chờ xác nhận blockchain...</span>
                  </>
                )}
                {transactionStatus === 'confirmed' && (
                  <>
                    <svg className="h-5 w-5 text-green-600 mr-2" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                    </svg>
                    <span className="text-green-700">Thanh toán thành công!</span>
                  </>
                )}
                {transactionStatus === 'failed' && (
                  <>
                    <svg className="h-5 w-5 text-red-600 mr-2" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                    </svg>
                    <span className="text-red-700">{errorMessage || 'Giao dịch thất bại'}</span>
                  </>
                )}
              </div>

              {transactionHash && (
                <div className="mt-3">
                  <p className="text-sm text-earth-600 mb-1">Transaction Hash:</p>
                  <div className="flex items-center bg-white rounded-lg p-2">
                    <code className="flex-1 text-xs break-all">{transactionHash}</code>
                    <button
                      onClick={() => copyToClipboard(transactionHash, 'hash')}
                      className="ml-2 p-1 text-earth-600 hover:text-warm-terracotta"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                      </svg>
                    </button>
                    <a
                      href={`${paymentData.explorer}/tx/${transactionHash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-2 p-1 text-blue-600 hover:text-blue-800"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                      </svg>
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pay Button */}
          {transactionStatus !== 'confirmed' && (
            <button
              onClick={sendPayment}
              disabled={isProcessing || isLoading}
              className="w-full btn bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700 text-white py-4 rounded-xl font-semibold disabled:opacity-50 flex items-center justify-center"
            >
              {isProcessing ? (
                <>
                  <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Đang xử lý...
                </>
              ) : (
                <>
                  <svg className="w-6 h-6 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Thanh toán {paymentData.amount} {paymentData.symbol}
                </>
              )}
            </button>
          )}
        </div>
      )}

      {/* Manual Transaction Hash Input */}
      <div className="mt-6 pt-6 border-t border-earth-200">
        <button
          onClick={() => setShowManualInput(!showManualInput)}
          className="text-sm text-earth-600 hover:text-warm-terracotta flex items-center"
        >
          <svg className={`w-4 h-4 mr-1 transform transition-transform ${showManualInput ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
          Đã thanh toán từ ví khác?
        </button>

        {showManualInput && (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-earth-600">
              Nếu bạn đã thanh toán từ một ví khác, nhập Transaction Hash để xác minh:
            </p>
            <input
              type="text"
              value={manualTxHash}
              onChange={(e) => setManualTxHash(e.target.value)}
              placeholder="0x..."
              className="w-full px-4 py-3 border border-earth-300 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            />
            <button
              onClick={handleManualVerify}
              className="w-full btn bg-earth-800 hover:bg-earth-900 text-white py-3 rounded-xl font-semibold"
            >
              Xác minh giao dịch
            </button>
          </div>
        )}
      </div>

      {/* Warnings */}
      <div className="mt-6 p-4 bg-yellow-50 rounded-xl">
        <h4 className="text-sm font-semibold text-yellow-800 mb-2">⚠️ Lưu ý quan trọng</h4>
        <ul className="text-xs text-yellow-700 space-y-1">
          <li>• Chỉ gửi <strong>{paymentData.symbol}</strong> trên mạng <strong>{paymentData.networkName}</strong></li>
          <li>• Gửi sai mạng hoặc token sẽ mất tiền vĩnh viễn</li>
          <li>• Thanh toán có hiệu lực trong 30 phút</li>
          <li>• Giữ lại Transaction Hash để theo dõi giao dịch</li>
        </ul>
      </div>

      {/* Payment Reference */}
      <div className="mt-4 text-center">
        <p className="text-xs text-earth-500">
          Mã tham chiếu: <span className="font-mono font-semibold">{paymentData.paymentReference}</span>
        </p>
      </div>
    </div>
  );
};

export default BlockchainPayment;
