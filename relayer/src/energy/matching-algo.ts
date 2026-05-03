export function simpleGreedyMatch(surplus: { id: string; amount: number }[], deficit: { id: string; amount: number }[]) {
    
	const matches: { from: string; to: string; amount: number }[] = [];
    let s = 0, d = 0;
	
    while (s < surplus.length && d < deficit.length) {
        const tradeAmount = Math.min(surplus[s].amount, deficit[d].amount);
		// We create a match object that indicates which household is supplying energy (from) and which household is consuming energy (to), 
		// along with the amount of energy being traded.
		// After recording the match, we update the remaining surplus and deficit amounts for the involved households. 
		// If a household's surplus or deficit is fully satisfied (i.e., reduced to zero), we move on to the next household in the respective list.
        matches.push({ from: surplus[s].id, to: deficit[d].id, amount: tradeAmount });
        surplus[s].amount -= tradeAmount;
        deficit[d].amount -= tradeAmount;
        if (surplus[s].amount === 0) s++;
        if (deficit[d].amount === 0) d++;
    }
    
	return matches;
}