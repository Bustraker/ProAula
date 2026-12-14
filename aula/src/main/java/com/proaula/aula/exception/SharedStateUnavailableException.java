package com.proaula.aula.exception;

public class SharedStateUnavailableException extends RuntimeException {
    public SharedStateUnavailableException(String message) {
        super(message);
    }

    public SharedStateUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
