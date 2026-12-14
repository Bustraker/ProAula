package com.proaula.aula;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.autoconfigure.session.SessionAutoConfiguration;
import org.springframework.boot.WebApplicationType;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication(exclude = SessionAutoConfiguration.class)
@EnableScheduling
@EntityScan(basePackages = "com.proaula.aula.Entity")
@EnableJpaRepositories(basePackages = "com.proaula.aula.Repository")
public class AulaApplication {

    public static void main(String[] args) {
        SpringApplication application = new SpringApplication(AulaApplication.class);
        boolean maintenanceCommand = isProductionMaintenanceCommand(args);
        if (maintenanceCommand) {
            application.setWebApplicationType(WebApplicationType.NONE);
        }

        ConfigurableApplicationContext context = application.run(args);
        if (maintenanceCommand) {
            context.close();
        } else {
            context.registerShutdownHook();
        }
    }

    static boolean isProductionMaintenanceCommand(String[] args) {
        return java.util.Arrays.stream(args)
            .anyMatch(argument -> argument.equals("--apply-production-maintenance")
                || argument.startsWith("--apply-production-maintenance="));
    }
}