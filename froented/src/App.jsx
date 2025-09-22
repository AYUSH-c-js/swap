import React, { useState, useEffect } from 'react';
import { ethers } from 'ethers';
import './App.css';

// BSC Testnet addresses
const TAX_TOKEN = "0xE3709891Abf7653f7b2352E71F37fBE80eA35650";
const SIMPLE_TOKEN = "0xE29be4E001edc474a6eDf1e3Ebb86F7314B9849F";
const PANCAKE_ROUTER = "0x9Ac64Cc6e4415144C455BD8E4837Fea55603e5c3";

// ABI for contracts
const ERC20_ABI = [
    "function balanceOf(address) view returns (uint256)",
    "function approve(address spender, uint256 amount) returns (bool)",
    "function allowance(address owner, address spender) view returns (uint256)",
    "function decimals() view returns (uint8)",
    "function name() view returns (string)",
    "function symbol() view returns (string)"
];

const PANCAKE_ROUTER_ABI = [
    "function getAmountsOut(uint amountIn, address[] calldata path) external view returns (uint[] memory amounts)",
    "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)",
    "function swapExactTokensForTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)"
];

function App() {
    const [account, setAccount] = useState('');
    const [provider, setProvider] = useState(null);
    const [signer, setSigner] = useState(null);
    const [isConnected, setIsConnected] = useState(false);
    const [amount, setAmount] = useState('');
    const [loading, setLoading] = useState(false);
    const [taxBalance, setTaxBalance] = useState('0');
    const [simpleBalance, setSimpleBalance] = useState('0');
    const [quote, setQuote] = useState(null);
    const [transactionHash, setTransactionHash] = useState('');

    // Check if MetaMask is installed
    const isMetaMaskInstalled = () => {
        return Boolean(window.ethereum && window.ethereum.isMetaMask);
    };

    // Check if already connected
    const checkConnection = async () => {
        if (isMetaMaskInstalled()) {
            try {
                const accounts = await window.ethereum.request({ method: 'eth_accounts' });
                if (accounts.length > 0) {
                    await setupProvider(accounts[0]);
                }
            } catch (error) {
                console.error("Error checking connection:", error);
            }
        }
    };

    // Setup provider and signer
    const setupProvider = async (userAddress) => {
        try {
            const web3Provider = new ethers.BrowserProvider(window.ethereum);
            const web3Signer = await web3Provider.getSigner();
            
            setProvider(web3Provider);
            setSigner(web3Signer);
            setAccount(userAddress);
            setIsConnected(true);
            
            // Load balances
            loadBalances(userAddress);
        } catch (error) {
            console.error("Error setting up provider:", error);
            throw error;
        }
    };

    // Connect to MetaMask with proper error handling
    const connectWallet = async () => {
        if (!isMetaMaskInstalled()) {
            alert('Please install MetaMask!');
            return;
        }

        try {
            // Request account access with proper error handling
            const accounts = await window.ethereum.request({ 
                method: 'eth_requestAccounts',
                params: [] // Some versions require empty params array
            });
            
            if (accounts && accounts.length > 0) {
                await setupProvider(accounts[0]);
            } else {
                throw new Error('No accounts returned from MetaMask');
            }
            
        } catch (error) {
            console.error("Error connecting:", error);
            
            // Handle specific MetaMask errors
            if (error.code === 4001) {
                alert('Please connect your MetaMask wallet to use this dApp.');
            } else if (error.code === -32002) {
                alert('MetaMask connection request already pending. Please check your MetaMask extension.');
            } else {
                alert('Error connecting to wallet: ' + error.message);
            }
        }
    };

    // Load token balances
    const loadBalances = async (userAddress) => {
        try {
            // TAX Token Balance
            const taxResponse = await fetch(
                `http://localhost:3001/api/balance/${TAX_TOKEN}/${userAddress}`
            );
            const taxData = await taxResponse.json();
            setTaxBalance(taxData.formatted || '0');

            // SIMPLE Token Balance
            const simpleResponse = await fetch(
                `http://localhost:3001/api/balance/${SIMPLE_TOKEN}/${userAddress}`
            );
            const simpleData = await simpleResponse.json();
            setSimpleBalance(simpleData.formatted || '0');

        } catch (error) {
            console.error("Error fetching balances:", error);
        }
    };

    // Get swap quote
    const getQuote = async (amountIn) => {
        if (!amountIn || amountIn <= 0) return;
        
        try {
            const response = await fetch(
                `http://localhost:3001/api/quote/${amountIn}/${TAX_TOKEN}/${SIMPLE_TOKEN}`
            );
            const quoteData = await response.json();
            setQuote(quoteData);
        } catch (error) {
            console.error("Error getting quote:", error);
        }
    };

    // Handle amount change
    const handleAmountChange = (e) => {
        const value = e.target.value;
        setAmount(value);
        
        if (value && value > 0) {
            getQuote(value);
        } else {
            setQuote(null);
        }
    };

    // Check allowance and approve if needed
    const checkAndApprove = async (amountToApprove) => {
        try {
            const taxTokenContract = new ethers.Contract(TAX_TOKEN, ERC20_ABI, signer);
            
            // Check current allowance
            const currentAllowance = await taxTokenContract.allowance(account, PANCAKE_ROUTER);
            const amountInWei = ethers.parseUnits(amountToApprove.toString(), 18);
            
            if (currentAllowance < amountInWei) {
                setLoading(true);
                const approveTx = await taxTokenContract.approve(PANCAKE_ROUTER, amountInWei);
                await approveTx.wait();
                setLoading(false);
                return true;
            }
            return true;
        } catch (error) {
            console.error("Approval error:", error);
            throw error;
        }
    };

    // Perform swap
    const handleSwap = async () => {
        if (!amount || amount <= 0) {
            alert('Please enter a valid amount');
            return;
        }

        if (!quote) {
            alert('Please wait for quote to load');
            return;
        }

        setLoading(true);
        setTransactionHash('');

        try {
            // First, check and approve allowance
            await checkAndApprove(amount);

            // Create router contract instance with signer
            const routerContract = new ethers.Contract(PANCAKE_ROUTER, PANCAKE_ROUTER_ABI, signer);
            
            // Prepare swap parameters
            const amountInWei = ethers.parseUnits(amount, 18);
            const amountOutMin = ethers.parseUnits(quote.minAmountOut, 18);
            const path = [TAX_TOKEN, SIMPLE_TOKEN];
            const deadline = Math.floor(Date.now() / 1000) + 1200; // 20 minutes

            // Execute swap
            const swapTx = await routerContract.swapExactTokensForTokensSupportingFeeOnTransferTokens(
                amountInWei,
                amountOutMin,
                path,
                account, // Send to user's own address
                deadline,
                { gasLimit: 300000 }
            );

            setTransactionHash(swapTx.hash);
            
            // Wait for confirmation
            const receipt = await swapTx.wait();
            console.log('Swap confirmed in block:', receipt.blockNumber);
            
            alert('Swap successful!');
            
            // Refresh balances
            loadBalances(account);
            
        } catch (error) {
            console.error('Swap error:', error);
            
            if (error.reason) {
                alert(`Swap failed: ${error.reason}`);
            } else if (error.message) {
                alert(`Swap failed: ${error.message}`);
            } else {
                alert('Swap failed. Please try again.');
            }
        } finally {
            setLoading(false);
        }
    };

    // Max button handler
    const setMaxAmount = () => {
        setAmount(taxBalance);
        getQuote(taxBalance);
    };

    // Listen for account changes
    useEffect(() => {
        // Check initial connection on component mount
        checkConnection();

        if (window.ethereum) {
            // Handle account changes
            const handleAccountsChanged = (accounts) => {
                if (accounts.length > 0) {
                    setAccount(accounts[0]);
                    loadBalances(accounts[0]);
                } else {
                    // User disconnected their wallet
                    setIsConnected(false);
                    setAccount('');
                    setTaxBalance('0');
                    setSimpleBalance('0');
                    setProvider(null);
                    setSigner(null);
                }
            };

            // Handle chain changes
            const handleChainChanged = (chainId) => {
                // Reload the page when network changes
                window.location.reload();
            };

            // Add event listeners
            window.ethereum.on('accountsChanged', handleAccountsChanged);
            window.ethereum.on('chainChanged', handleChainChanged);

            // Cleanup function
            return () => {
                if (window.ethereum) {
                    window.ethereum.removeListener('accountsChanged', handleAccountsChanged);
                    window.ethereum.removeListener('chainChanged', handleChainChanged);
                }
            };
        }
    }, []);

    return (
        <div className="App">
            <header className="App-header">
                <h1>🍫 PancakeSwap Interface</h1>
                <p>Swap TAX ↔ SIMPLE on BSC Testnet</p>
                
                {!isConnected ? (
                    <div className="connection-section">
                        <button onClick={connectWallet} className="connect-btn">
                            Connect MetaMask
                        </button>
                        {!isMetaMaskInstalled() && (
                            <p className="install-prompt">
                                Don't have MetaMask?{' '}
                                <a 
                                    href="https://metamask.io/download.html" 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                >
                                    Install it here
                                </a>
                            </p>
                        )}
                    </div>
                ) : (
                    <div className="swap-container">
                        <div className="wallet-info">
                            <p>Connected: {account.slice(0, 6)}...{account.slice(-4)}</p>
                            <div className="balances">
                                <p>TAX Balance: {parseFloat(taxBalance).toFixed(4)}</p>
                                <p>SIMPLE Balance: {parseFloat(simpleBalance).toFixed(4)}</p>
                            </div>
                        </div>

                        <div className="swap-form">
                            <h2>Swap</h2>
                            
                            <div className="input-section">
                                <div className="input-group">
                                    <label>You pay:</label>
                                    <div className="input-with-max">
                                        <input
                                            type="number"
                                            value={amount}
                                            onChange={handleAmountChange}
                                            placeholder="0.0"
                                            step="0.001"
                                        />
                                        <button onClick={setMaxAmount} className="max-btn">MAX</button>
                                    </div>
                                    <span className="token-label">TAX</span>
                                </div>

                                <div className="arrow">↓</div>

                                <div className="input-group">
                                    <label>You receive:</label>
                                    <div className="output-amount">
                                        {quote ? `${parseFloat(quote.amountOut).toFixed(6)}` : '0.0'}
                                    </div>
                                    <span className="token-label">SIMPLE</span>
                                </div>
                            </div>

                            {quote && (
                                <div className="quote-info">
                                    <p>Minimum received: {parseFloat(quote.minAmountOut).toFixed(6)} SIMPLE</p>
                                    <p>Slippage tolerance: 5%</p>
                                </div>
                            )}

                            <button 
                                onClick={handleSwap} 
                                disabled={loading || !amount || amount <= 0}
                                className="swap-btn"
                            >
                                {loading ? 'Swapping...' : 'Swap'}
                            </button>

                            {transactionHash && (
                                <div className="transaction-info">
                                    <p>✅ Transaction submitted!</p>
                                    <a 
                                        href={`https://testnet.bscscan.com/tx/${transactionHash}`} 
                                        target="_blank" 
                                        rel="noopener noreferrer"
                                    >
                                        View on BscScan
                                    </a>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </header>
        </div>
    );
}

export default App;