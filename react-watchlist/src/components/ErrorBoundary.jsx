import React from 'react';
import { RotateCcw } from 'lucide-react';

class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, message: '' };
    }

    static getDerivedStateFromError(error) {
        return {
            hasError: true,
            message: error?.message || 'An unexpected error occurred.'
        };
    }

    componentDidCatch(error, info) {
        console.error('Reelcase runtime error:', error, info);
    }

    handleReload = () => {
        window.location.reload();
    };

    render() {
        if (this.state.hasError) {
            return (
                <div className="error-boundary-screen" role="alert">
                    <div className="error-boundary-card">
                        <img src="/logo.svg" alt="Reelcase" width={40} height={40} />
                        <h1>Something went wrong</h1>
                        <p>{this.state.message}</p>
                        <button type="button" className="btn btn--primary" onClick={this.handleReload}>
                            <RotateCcw size={16} /> Reload Reelcase
                        </button>
                    </div>
                </div>
            );
        }
        return this.props.children;
    }
}

export default ErrorBoundary;
