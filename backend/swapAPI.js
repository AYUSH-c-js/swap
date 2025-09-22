const express = require('express');
const cors = require('cors');
const ethers = require("ethers");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

// Helper function to get provider
function getProvider() {
    return new ethers.JsonRpcProvider("https://go.getblock.io/d2622a3920ad4f589831a86ac36c9079");
}

// Get token balance
app.get('/api/balance/:tokenAddress/:userAddress', async (req, res) => {
    try {
        const { tokenAddress, userAddress } = req.params;
        const provider = getProvider();
        
        const ERC20_ABI = ["function balanceOf(address) view returns (uint256)"];
        const tokenContract = new ethers.Contract(tokenAddress, ERC20_ABI, provider);
        
        const balance = await tokenContract.balanceOf(userAddress);
        const decimals = await tokenContract.decimals?.().catch(() => 18); // Default to 18 if not available
        
        res.json({ 
            balance: balance.toString(),
            formatted: ethers.formatUnits(balance, decimals)
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get swap quote
app.get('/api/quote/:amountIn/:tokenIn/:tokenOut', async (req, res) => {
    try {
        const { amountIn, tokenIn, tokenOut } = req.params;
        const provider = getProvider();
        
        const PANCAKE_ROUTER = "0x9Ac64Cc6e4415144C455BD8E4837Fea55603e5c3";
        const PANCAKE_ROUTER_ABI = [
            "function getAmountsOut(uint amountIn, address[] calldata path) external view returns (uint[] memory amounts)"
        ];

        const pancakeRouter = new ethers.Contract(PANCAKE_ROUTER, PANCAKE_ROUTER_ABI, provider);
        
        const path = [tokenIn, tokenOut];
        const amountInWei = ethers.parseUnits(amountIn, 18);
        
        const amountsOut = await pancakeRouter.getAmountsOut(amountInWei, path);
        const amountOut = amountsOut[1];
        
        res.json({
            amountIn: amountIn,
            amountOut: ethers.formatUnits(amountOut, 18),
            minAmountOut: ethers.formatUnits(amountOut * 95n / 100n, 18), // 5% slippage
            path: path
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get token info
app.get('/api/token-info/:tokenAddress', async (req, res) => {
    try {
        const { tokenAddress } = req.params;
        const provider = getProvider();
        
        const ERC20_ABI = [
            "function name() view returns (string)",
            "function symbol() view returns (string)",
            "function decimals() view returns (uint8)"
        ];

        const tokenContract = new ethers.Contract(tokenAddress, ERC20_ABI, provider);
        
        const [name, symbol, decimals] = await Promise.all([
            tokenContract.name(),
            tokenContract.symbol(),
            tokenContract.decimals()
        ]);
        
        res.json({ name, symbol, decimals });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`Backend API running on port ${PORT}`);
});